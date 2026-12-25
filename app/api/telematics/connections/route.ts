import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import {
  encryptTelematicsSecret,
  maskSecret,
  getTelematicsProvider,
  TelematicsProviderName,
} from '@/lib/telematics';
import { logAuditEvent } from '@/lib/audit/logger';
import { checkFeatureEntitlement } from '@/lib/billing/entitlements';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();

    const connections = await prisma.telematicsConnection.findMany({
      where: { organizationId: orgId },
      include: {
        _count: {
          select: {
            deviceMappings: true,
            gpsObservations: true,
            telematicsAlerts: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const sanitized = connections.map((conn) => ({
      id: conn.id,
      provider: conn.provider,
      displayName: conn.displayName,
      status: conn.status,
      isMock: conn.isMock,
      hasApiKey: Boolean(conn.encryptedApiKey),
      hasAccessToken: Boolean(conn.encryptedAccessToken),
      lastSyncAt: conn.lastSyncAt,
      lastError: conn.lastError,
      createdAt: conn.createdAt,
      mappingCount: conn._count.deviceMappings,
      observationCount: conn._count.gpsObservations,
      alertCount: conn._count.telematicsAlerts,
    }));

    return NextResponse.json({ connections: sanitized });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to list telematics connections' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const body = await req.json();

    // Phase 9.3: Entitlement check for telematics connections
    const entitlement = await checkFeatureEntitlement(orgId, 'TELEMATICS_CONNECTION');
    if (!entitlement.allowed) {
      return NextResponse.json(
        { error: entitlement.reason, code: 'ENTITLEMENT_LIMIT_REACHED', limit: entitlement.limit },
        { status: 403 }
      );
    }

    const {
      provider,
      displayName,
      apiKey,
      apiSecret,
      accessToken,
      refreshToken,
      metadata,
      isMock,
    } = body;

    const validProviders: TelematicsProviderName[] = ['SAMSARA', 'MOTIVE', 'GEOTAB', 'MOCK'];
    if (!validProviders.includes(provider)) {
      return NextResponse.json(
        { error: `Invalid provider: ${provider}. Allowed: ${validProviders.join(', ')}` },
        { status: 400 }
      );
    }

    const adapter = getTelematicsProvider(provider as TelematicsProviderName);

    // Test handshake before persisting
    const testResult = await adapter.testConnection({
      apiKey,
      apiSecret,
      accessToken,
      refreshToken,
      metadata,
    });

    if (!testResult.success && provider !== 'MOCK') {
      return NextResponse.json(
        { error: `Provider connection test failed: ${testResult.message}` },
        { status: 400 }
      );
    }

    // Encrypt sensitive credentials using AES-256-GCM
    const encryptedApiKey = apiKey ? encryptTelematicsSecret(apiKey) : null;
    const encryptedApiSecret = apiSecret ? encryptTelematicsSecret(apiSecret) : null;
    const encryptedAccessToken = accessToken ? encryptTelematicsSecret(accessToken) : null;
    const encryptedRefreshToken = refreshToken ? encryptTelematicsSecret(refreshToken) : null;

    const connection = await prisma.telematicsConnection.create({
      data: {
        organizationId: orgId,
        provider,
        displayName: displayName || `${provider} Connection`,
        status: testResult.success ? 'CONNECTED' : 'ERROR',
        encryptedApiKey,
        encryptedApiSecret,
        encryptedAccessToken,
        encryptedRefreshToken,
        metadataJson: metadata ? JSON.stringify(metadata) : null,
        isMock: provider === 'MOCK' || Boolean(isMock),
        lastError: testResult.success ? null : testResult.message,
        lastSyncAt: testResult.success ? new Date() : null,
      },
    });

    // Automatically seed mappings if MOCK provider
    if (provider === 'MOCK') {
      const fleetMappings = await adapter.fetchFleetMappings({});
      const existingTrucks = await prisma.truck.findMany({ where: { organizationId: orgId } });
      const existingDrivers = await prisma.driver.findMany({ where: { organizationId: orgId } });

      for (let i = 0; i < fleetMappings.vehicles.length; i++) {
        const v = fleetMappings.vehicles[i];
        const matchedTruck = existingTrucks[i % existingTrucks.length];
        const matchedDriver = existingDrivers[i % existingDrivers.length];

        await prisma.telematicsDeviceMapping.create({
          data: {
            organizationId: orgId,
            connectionId: connection.id,
            provider: 'MOCK',
            externalVehicleId: v.externalVehicleId,
            externalDriverId: fleetMappings.drivers[i]?.externalDriverId || null,
            truckId: matchedTruck?.id || null,
            driverId: matchedDriver?.id || null,
            lastSeenAt: new Date(),
          },
        });
      }
    }

    await logAuditEvent({
      organizationId: orgId,
      entityType: 'TELEMATICS_CONNECTION',
      entityId: connection.id,
      action: 'CREATE',
      details: {
        provider,
        displayName: connection.displayName,
        isMock: connection.isMock,
      },
    });

    return NextResponse.json({
      success: true,
      connection: {
        id: connection.id,
        provider: connection.provider,
        displayName: connection.displayName,
        status: connection.status,
        isMock: connection.isMock,
      },
      message: testResult.message,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to create telematics connection' },
      { status: 500 }
    );
  }
}
