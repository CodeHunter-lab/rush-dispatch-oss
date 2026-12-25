import { prisma } from '@/lib/prisma';
import { VehicleLocationObservation, MovementState } from './types';

export const MAX_OBSERVATION_HISTORY_PER_TRUCK = 500;
export const STALE_GPS_THRESHOLD_MINUTES = 30;

export interface IngestGpsOptions {
  organizationId: string;
  truckId: string;
  connectionId?: string | null;
  externalVehicleId?: string | null;
  observation: VehicleLocationObservation;
}

/**
 * Validates geographic coordinates
 */
export function validateCoordinates(lat: number, lon: number): boolean {
  if (typeof lat !== 'number' || typeof lon !== 'number') return false;
  if (isNaN(lat) || isNaN(lon)) return false;
  if (lat < -90 || lat > 90) return false;
  if (lon < -180 || lon > 180) return false;
  return true;
}

/**
 * Calculates Great-Circle (Haversine) distance between two points in statute miles.
 * Clearly labeled as an estimated straight-line geographic distance, NOT road miles.
 */
export function calculateGreatCircleDistanceMiles(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  if (!validateCoordinates(lat1, lon1) || !validateCoordinates(lat2, lon2)) {
    return 0;
  }

  const toRad = (value: number) => (value * Math.PI) / 180;
  const R = 3958.8; // Earth radius in statute miles

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;

  return Math.round(distance * 10) / 10; // 1 decimal place
}

/**
 * Determines whether an observation timestamp is stale (> 30 minutes)
 */
export function isObservationStale(observationTime: Date | string): boolean {
  const time = typeof observationTime === 'string' ? new Date(observationTime) : observationTime;
  const ageMinutes = (Date.now() - time.getTime()) / (1000 * 60);
  return ageMinutes > STALE_GPS_THRESHOLD_MINUTES;
}

/**
 * Ingests a validated GPS observation for a fleet truck
 */
export async function ingestGpsObservation(options: IngestGpsOptions): Promise<{
  observationId: string;
  isNewer: boolean;
  isDuplicate: boolean;
}> {
  const { organizationId, truckId, connectionId, externalVehicleId, observation } = options;

  // 1. Validate geographic coordinates
  if (!validateCoordinates(observation.latitude, observation.longitude)) {
    throw new Error(
      `Malformed GPS coordinates: latitude=${observation.latitude}, longitude=${observation.longitude}`
    );
  }

  // 2. Fetch the target truck to check monotonic timestamp
  const truck = await prisma.truck.findFirst({
    where: { id: truckId, organizationId },
  });

  if (!truck) {
    throw new Error(`Fleet truck not found or access denied: ${truckId}`);
  }

  const obsTime = new Date(observation.observationTime);
  const isStale = isObservationStale(obsTime);

  // 3. Check for exact duplicate observation
  const existingObs = await prisma.truckGpsObservation.findFirst({
    where: {
      truckId,
      observationTime: obsTime,
    },
  });

  if (existingObs) {
    return {
      observationId: existingObs.id,
      isNewer: false,
      isDuplicate: true,
    };
  }

  // 4. Record new observation in history table
  const created = await prisma.truckGpsObservation.create({
    data: {
      organizationId,
      truckId,
      connectionId: connectionId || null,
      externalVehicleId: externalVehicleId || null,
      latitude: observation.latitude,
      longitude: observation.longitude,
      altitudeMeters: observation.altitudeMeters || null,
      headingDegrees: observation.headingDegrees || null,
      speedMph: observation.speedMph || 0,
      accuracyMeters: observation.accuracyMeters || null,
      movementState: observation.movementState || 'UNKNOWN',
      engineState: observation.engineState || null,
      odometerMiles: observation.odometerMiles || null,
      fuelPercent: observation.fuelPercent || null,
      locationCity: observation.locationCity || null,
      locationState: observation.locationState || null,
      locationDescription: observation.locationDescription || null,
      observationTime: obsTime,
      ingestedAt: new Date(),
      dataSource: observation.dataSource || 'PROVIDER_REPORTED',
      isStale,
      rawPayloadJson: observation.rawPayload ? JSON.stringify(observation.rawPayload) : null,
    },
  });

  // 5. Monotonic Protection: Only update Truck last-known position if obsTime is strictly newer
  const isNewer = !truck.lastLocationTime || obsTime.getTime() > truck.lastLocationTime.getTime();

  if (isNewer) {
    const locationAddress =
      observation.locationDescription ||
      (observation.locationCity && observation.locationState
        ? `${observation.locationCity}, ${observation.locationState}`
        : `${observation.latitude.toFixed(4)}, ${observation.longitude.toFixed(4)}`);

    await prisma.truck.update({
      where: { id: truckId },
      data: {
        lastKnownLatitude: observation.latitude,
        lastKnownLongitude: observation.longitude,
        lastLocationTime: obsTime,
        lastLocationAddress: locationAddress,
        movementStatus: observation.movementState,
        telematicsSource: observation.dataSource,
      },
    });
  }

  // 6. Enforce bounded observation retention (clean up older records past limit)
  const totalCount = await prisma.truckGpsObservation.count({
    where: { truckId },
  });

  if (totalCount > MAX_OBSERVATION_HISTORY_PER_TRUCK) {
    const oldestToKeep = await prisma.truckGpsObservation.findMany({
      where: { truckId },
      orderBy: { observationTime: 'desc' },
      skip: MAX_OBSERVATION_HISTORY_PER_TRUCK - 1,
      take: 1,
      select: { observationTime: true },
    });

    if (oldestToKeep.length > 0) {
      await prisma.truckGpsObservation.deleteMany({
        where: {
          truckId,
          observationTime: { lt: oldestToKeep[0].observationTime },
        },
      });
    }
  }

  return {
    observationId: created.id,
    isNewer,
    isDuplicate: false,
  };
}
