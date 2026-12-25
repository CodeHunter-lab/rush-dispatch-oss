import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId();
    const alertId = params.id;
    const body = await req.json();

    const { status } = body;
    const validStatuses = ['ACTIVE', 'ACKNOWLEDGED', 'RESOLVED', 'DISMISSED'];

    if (!validStatuses.includes(status)) {
      return NextResponse.json(
        { error: `Invalid status: ${status}. Allowed: ${validStatuses.join(', ')}` },
        { status: 400 }
      );
    }

    const alert = await prisma.telematicsAlert.findFirst({
      where: { id: alertId, organizationId: orgId },
    });

    if (!alert) {
      return NextResponse.json(
        { error: 'Alert not found or access denied' },
        { status: 404 }
      );
    }

    const updated = await prisma.telematicsAlert.update({
      where: { id: alert.id },
      data: {
        status,
        resolvedAt: status === 'RESOLVED' || status === 'DISMISSED' ? new Date() : null,
      },
    });

    return NextResponse.json({ success: true, alert: updated });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to update alert' },
      { status: 500 }
    );
  }
}
