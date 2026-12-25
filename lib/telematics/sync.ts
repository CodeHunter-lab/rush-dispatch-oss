import { prisma } from '@/lib/prisma';
import {
  getTelematicsProvider,
  TelematicsProviderName,
  TelematicsCredentials,
  decryptTelematicsSecret,
  SyncResult,
} from './index';
import { ingestGpsObservation } from './gps';
import { reconcileDriverDutyEvent } from './hos-reconciliation';

/**
 * Runs a bounded synchronization cycle for a telematics connection
 */
export async function syncTelematicsConnection(options: {
  connectionId: string;
  organizationId: string;
}): Promise<SyncResult> {
  const { connectionId, organizationId } = options;

  const connection = await prisma.telematicsConnection.findFirst({
    where: { id: connectionId, organizationId },
    include: { deviceMappings: true },
  });

  if (!connection) {
    return {
      success: false,
      provider: 'MOCK',
      vehiclesFetched: 0,
      locationsIngested: 0,
      dutyEventsIngested: 0,
      errors: ['Telematics connection not found or access denied'],
      syncedAt: new Date(),
    };
  }

  if (connection.status === 'DISCONNECTED') {
    return {
      success: false,
      provider: connection.provider as TelematicsProviderName,
      vehiclesFetched: 0,
      locationsIngested: 0,
      dutyEventsIngested: 0,
      errors: ['Connection is currently DISCONNECTED. Please reconnect provider in settings.'],
      syncedAt: new Date(),
    };
  }

  const adapter = getTelematicsProvider(connection.provider as TelematicsProviderName);

  // Decrypt stored credentials
  const credentials: TelematicsCredentials = {
    apiKey: connection.encryptedApiKey ? decryptTelematicsSecret(connection.encryptedApiKey) : undefined,
    apiSecret: connection.encryptedApiSecret ? decryptTelematicsSecret(connection.encryptedApiSecret) : undefined,
    accessToken: connection.encryptedAccessToken ? decryptTelematicsSecret(connection.encryptedAccessToken) : undefined,
    refreshToken: connection.encryptedRefreshToken ? decryptTelematicsSecret(connection.encryptedRefreshToken) : undefined,
    tokenExpiresAt: connection.tokenExpiresAt || undefined,
    metadata: connection.metadataJson ? JSON.parse(connection.metadataJson) : {},
  };

  const errors: string[] = [];
  let locationsIngested = 0;
  let dutyEventsIngested = 0;
  let vehiclesFetched = 0;

  // 1. Ingest Vehicle Locations
  try {
    const locResult = await adapter.fetchVehicleLocations(credentials);
    vehiclesFetched = locResult.observations.length;

    for (const obs of locResult.observations) {
      // Find matching device mapping
      const mapping = connection.deviceMappings.find(
        (m) => m.externalVehicleId === obs.externalVehicleId && m.syncEnabled
      );

      if (mapping && mapping.truckId) {
        await ingestGpsObservation({
          organizationId,
          truckId: mapping.truckId,
          connectionId: connection.id,
          externalVehicleId: obs.externalVehicleId,
          observation: obs,
        });
        locationsIngested++;
      } else {
        // Record unmapped device alert if needed
        const existingAlert = await prisma.telematicsAlert.findFirst({
          where: {
            organizationId,
            connectionId: connection.id,
            alertType: 'UNMAPPED_DEVICE',
            title: `Unmapped Telematics Vehicle: ${obs.externalVehicleId}`,
            status: 'ACTIVE',
          },
        });

        if (!existingAlert) {
          await prisma.telematicsAlert.create({
            data: {
              organizationId,
              connectionId: connection.id,
              alertType: 'UNMAPPED_DEVICE',
              severity: 'LOW',
              title: `Unmapped Telematics Vehicle: ${obs.externalVehicleId}`,
              message: `Received GPS observations from external vehicle ID ${obs.externalVehicleId}, but it is not linked to any Rush Dispatch fleet truck.`,
              status: 'ACTIVE',
            },
          });
        }
      }
    }
  } catch (locErr: any) {
    errors.push(`Location sync failed: ${locErr?.message || 'Unknown error'}`);
  }

  // 2. Ingest Driver HOS Records
  try {
    const hosResult = await adapter.fetchDriverDutyStatuses(credentials);

    for (const duty of hosResult.dutyEvents) {
      const mapping = connection.deviceMappings.find(
        (m) => m.externalDriverId === duty.externalDriverId && m.syncEnabled
      );

      if (mapping && mapping.driverId) {
        await reconcileDriverDutyEvent({
          organizationId,
          driverId: mapping.driverId,
          connectionId: connection.id,
          dutyEvent: duty,
        });
        dutyEventsIngested++;
      }
    }
  } catch (hosErr: any) {
    errors.push(`HOS sync failed: ${hosErr?.message || 'Unknown error'}`);
  }

  const success = errors.length === 0;

  // Update connection sync timestamp and error status
  await prisma.telematicsConnection.update({
    where: { id: connection.id },
    data: {
      lastSyncAt: new Date(),
      lastError: success ? null : errors.join('; '),
      status: success ? 'CONNECTED' : 'ERROR',
    },
  });

  return {
    success,
    provider: connection.provider as TelematicsProviderName,
    vehiclesFetched,
    locationsIngested,
    dutyEventsIngested,
    errors,
    syncedAt: new Date(),
  };
}
