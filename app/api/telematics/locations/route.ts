import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { isObservationStale } from '@/lib/telematics/gps';

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();

    const trucks = await prisma.truck.findMany({
      where: { organizationId: orgId },
      include: {
        drivers: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            isAvailable: true,
          },
        },
        loads: {
          where: {
            status: { in: ['BOOKED', 'DISPATCHED', 'IN_TRANSIT'] },
          },
          select: {
            id: true,
            refNumber: true,
            originCity: true,
            originState: true,
            destinationCity: true,
            destinationState: true,
            status: true,
          },
          take: 1,
        },
        deviceMappings: {
          select: {
            id: true,
            provider: true,
            externalVehicleId: true,
            lastSeenAt: true,
          },
        },
      },
      orderBy: { unitNumber: 'asc' },
    });

    const locations = trucks.map((t) => {
      const isStale = t.lastLocationTime ? isObservationStale(t.lastLocationTime) : true;
      const isSimulated = t.telematicsSource === 'SIMULATED' || t.deviceMappings.some((m) => m.provider === 'MOCK');

      return {
        truckId: t.id,
        unitNumber: t.unitNumber,
        equipmentType: t.equipmentType,
        status: t.status,
        latitude: t.lastKnownLatitude,
        longitude: t.lastKnownLongitude,
        lastLocationTime: t.lastLocationTime,
        lastLocationAddress: t.lastLocationAddress,
        movementStatus: t.movementStatus || 'UNKNOWN',
        telematicsSource: t.telematicsSource || 'MANUAL',
        isStale,
        isSimulated,
        hasGps: Boolean(t.lastKnownLatitude && t.lastKnownLongitude),
        driver: t.drivers[0] || null,
        activeLoad: t.loads[0] || null,
        providerMapping: t.deviceMappings[0] || null,
      };
    });

    return NextResponse.json({
      locations,
      totalTrucks: trucks.length,
      trackedTrucks: locations.filter((l) => l.hasGps).length,
      movingCount: locations.filter((l) => l.movementStatus === 'MOVING').length,
      staleCount: locations.filter((l) => l.hasGps && l.isStale).length,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to list fleet locations' },
      { status: 500 }
    );
  }
}
