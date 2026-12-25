import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { evaluateFleetTelematicsAlerts } from '@/lib/telematics/alerts';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || 'ACTIVE';

    // Run active scan to detect new alerts
    await evaluateFleetTelematicsAlerts(orgId);

    const where: any = { organizationId: orgId };
    if (status !== 'ALL') {
      where.status = status;
    }

    const alerts = await prisma.telematicsAlert.findMany({
      where,
      include: {
        truck: {
          select: { id: true, unitNumber: true, lastLocationAddress: true },
        },
        driver: {
          select: { id: true, fullName: true, phone: true },
        },
        connection: {
          select: { id: true, provider: true, displayName: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return NextResponse.json({ alerts, count: alerts.length });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to list telematics alerts' },
      { status: 500 }
    );
  }
}
