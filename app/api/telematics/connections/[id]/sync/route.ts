import { NextRequest, NextResponse } from 'next/server';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { syncTelematicsConnection } from '@/lib/telematics/sync';
import { logAuditEvent } from '@/lib/audit/logger';

export const dynamic = 'force-dynamic';

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId();
    const connectionId = params.id;

    const summary = await syncTelematicsConnection({
      connectionId,
      organizationId: orgId,
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: 'TELEMATICS_CONNECTION',
      entityId: connectionId,
      action: 'UPDATE',
      details: {
        action: 'SYNC',
        vehiclesFetched: summary.vehiclesFetched,
        locationsIngested: summary.locationsIngested,
        dutyEventsIngested: summary.dutyEventsIngested,
        success: summary.success,
      },
    });

    return NextResponse.json(summary);
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to sync telematics connection' },
      { status: 500 }
    );
  }
}
