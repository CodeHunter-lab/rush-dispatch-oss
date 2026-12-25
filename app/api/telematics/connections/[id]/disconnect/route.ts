import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { logAuditEvent } from '@/lib/audit/logger';

export const dynamic = 'force-dynamic';

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId();
    const connectionId = params.id;

    const connection = await prisma.telematicsConnection.findFirst({
      where: { id: connectionId, organizationId: orgId },
    });

    if (!connection) {
      return NextResponse.json(
        { error: 'Telematics connection not found or access denied' },
        { status: 404 }
      );
    }

    // Safely update to DISCONNECTED and purge stored secrets
    await prisma.telematicsConnection.update({
      where: { id: connection.id },
      data: {
        status: 'DISCONNECTED',
        encryptedApiKey: null,
        encryptedApiSecret: null,
        encryptedAccessToken: null,
        encryptedRefreshToken: null,
        lastError: 'Disconnected by dispatcher',
      },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: 'TELEMATICS_CONNECTION',
      entityId: connection.id,
      action: 'UPDATE',
      details: {
        action: 'DISCONNECTED',
        provider: connection.provider,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Disconnected provider ${connection.provider} and purged stored credentials.`,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to disconnect telematics connection' },
      { status: 500 }
    );
  }
}
