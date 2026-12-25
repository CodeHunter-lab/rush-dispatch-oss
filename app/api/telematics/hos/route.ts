import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { getDriverReconciledHos, ELD_ADVISORY_DISCLAIMER } from '@/lib/telematics/hos-reconciliation';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const { searchParams } = new URL(req.url);
    const driverId = searchParams.get('driverId');

    if (driverId) {
      const single = await getDriverReconciledHos({ driverId, organizationId: orgId });
      return NextResponse.json(single);
    }

    const drivers = await prisma.driver.findMany({
      where: { organizationId: orgId },
      select: { id: true, fullName: true, isAvailable: true },
      orderBy: { fullName: 'asc' },
    });

    const summaries = await Promise.all(
      drivers.map(async (d) => {
        try {
          return await getDriverReconciledHos({ driverId: d.id, organizationId: orgId });
        } catch {
          return null;
        }
      })
    );

    const activeSummaries = summaries.filter(Boolean);

    return NextResponse.json({
      drivers: activeSummaries,
      count: activeSummaries.length,
      disclaimer: ELD_ADVISORY_DISCLAIMER,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to list HOS telematics status' },
      { status: 500 }
    );
  }
}
