import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: { truckId: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId();
    const truckId = params.truckId;
    const { searchParams } = new URL(req.url);
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get('limit') || '50', 10)));

    const truck = await prisma.truck.findFirst({
      where: { id: truckId, organizationId: orgId },
      select: { id: true, unitNumber: true, equipmentType: true },
    });

    if (!truck) {
      return NextResponse.json(
        { error: 'Truck not found or access denied' },
        { status: 404 }
      );
    }

    const observations = await prisma.truckGpsObservation.findMany({
      where: { truckId, organizationId: orgId },
      orderBy: { observationTime: 'desc' },
      take: limit,
      select: {
        id: true,
        latitude: true,
        longitude: true,
        altitudeMeters: true,
        headingDegrees: true,
        speedMph: true,
        accuracyMeters: true,
        movementState: true,
        engineState: true,
        odometerMiles: true,
        fuelPercent: true,
        locationCity: true,
        locationState: true,
        locationDescription: true,
        observationTime: true,
        dataSource: true,
        isStale: true,
      },
    });

    return NextResponse.json({
      truck,
      observations,
      count: observations.length,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to fetch GPS history' },
      { status: 500 }
    );
  }
}
