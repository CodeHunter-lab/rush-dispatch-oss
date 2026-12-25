import { NextRequest, NextResponse } from 'next/server';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { ingestGpsObservation } from '@/lib/telematics/gps';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const body = await req.json();

    const {
      truckId,
      latitude,
      longitude,
      speedMph,
      headingDegrees,
      accuracyMeters,
      movementState,
      locationCity,
      locationState,
      locationDescription,
      observationTime,
      dataSource,
      externalVehicleId,
    } = body;

    if (!truckId) {
      return NextResponse.json({ error: 'truckId is required' }, { status: 400 });
    }

    if (typeof latitude !== 'number' || typeof longitude !== 'number') {
      return NextResponse.json({ error: 'Valid numeric latitude and longitude required' }, { status: 400 });
    }

    const obsTime = observationTime ? new Date(observationTime) : new Date();

    const result = await ingestGpsObservation({
      organizationId: orgId,
      truckId,
      externalVehicleId,
      observation: {
        externalVehicleId: externalVehicleId || truckId,
        latitude,
        longitude,
        speedMph: typeof speedMph === 'number' ? speedMph : 0,
        headingDegrees: typeof headingDegrees === 'number' ? headingDegrees : null,
        accuracyMeters: typeof accuracyMeters === 'number' ? accuracyMeters : null,
        movementState: movementState || (speedMph && speedMph > 2 ? 'MOVING' : 'STOPPED'),
        locationCity,
        locationState,
        locationDescription,
        observationTime: obsTime,
        ingestedAt: new Date(),
        dataSource: dataSource || 'MANUAL',
      },
    });

    return NextResponse.json({
      success: true,
      observationId: result.observationId,
      isNewer: result.isNewer,
      isDuplicate: result.isDuplicate,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to ingest GPS observation' },
      { status: 500 }
    );
  }
}
