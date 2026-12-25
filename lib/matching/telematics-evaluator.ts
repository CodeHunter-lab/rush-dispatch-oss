import { TruckUnit, LoadRecord } from '../types';
import { evaluateTruckLoadMatch, MatchEvaluationResult } from './evaluator';
import { calculateGreatCircleDistanceMiles, isObservationStale } from '../telematics/gps';
import { HosStatusResult } from '../hos/calculator';

// Standard coordinates dictionary for primary US freight market centers
export const US_FREIGHT_CENTERS: Record<string, { lat: number; lon: number }> = {
  'CHICAGO, IL': { lat: 41.8781, lon: -87.6298 },
  'JOLIET, IL': { lat: 41.525, lon: -88.0817 },
  'DALLAS, TX': { lat: 32.7767, lon: -96.797 },
  'FORT WORTH, TX': { lat: 32.7555, lon: -97.3308 },
  'HOUSTON, TX': { lat: 29.7604, lon: -95.3698 },
  'ATLANTA, GA': { lat: 33.749, lon: -84.388 },
  'INDIANAPOLIS, IN': { lat: 39.7684, lon: -86.1581 },
  'COLUMBUS, OH': { lat: 39.9612, lon: -82.9988 },
  'KANSAS CITY, MO': { lat: 39.0997, lon: -94.5786 },
  'ST. LOUIS, MO': { lat: 38.627, lon: -90.1994 },
  'MEMPHIS, TN': { lat: 35.1495, lon: -90.049 },
  'NASHVILLE, TN': { lat: 36.1627, lon: -86.7816 },
  'CHARLOTTE, NC': { lat: 35.2271, lon: -80.8431 },
  'LOS ANGELES, CA': { lat: 34.0522, lon: -118.2437 },
  'ONTARIO, CA': { lat: 34.0633, lon: -117.6509 },
  'PHOENIX, AZ': { lat: 33.4484, lon: -112.074 },
  'DENVER, CO': { lat: 39.7392, lon: -104.9903 },
  'SEATTLE, WA': { lat: 47.6062, lon: -122.3321 },
  'ALLENTOWN, PA': { lat: 40.6084, lon: -75.4902 },
};

export interface TelematicsTruckUnit extends TruckUnit {
  lastKnownLatitude?: number | null;
  lastKnownLongitude?: number | null;
  lastLocationTime?: Date | string | null;
  lastLocationAddress?: string | null;
  movementStatus?: string | null;
  telematicsSource?: string | null;
}

export interface TelematicsMatchResult extends MatchEvaluationResult {
  hasGpsLocation: boolean;
  gpsFreshness: 'FRESH' | 'STALE' | 'UNKNOWN';
  estimatedStraightLineDeadheadMiles: number;
  deadheadEstimateProvenance: 'GEOGRAPHIC_ESTIMATE' | 'USER_ASSUMPTION';
  telematicsSource: string;
  driverHosFeasible: boolean;
  telematicsScore: number;
  recommendationReason: string;
}

/**
 * Resolves standard coordinates for an origin or destination string like "Dallas, TX"
 */
export function resolveCityCoordinates(cityState: string): { lat: number; lon: number } | null {
  if (!cityState) return null;
  const normalized = cityState.trim().toUpperCase();
  return US_FREIGHT_CENTERS[normalized] || null;
}

/**
 * Evaluates a truck against a load considering real-time telematics position and driver HOS
 */
export function evaluateTelematicsTruckMatch(options: {
  truck: TelematicsTruckUnit;
  load: LoadRecord;
  driverHos?: HosStatusResult | null;
}): TelematicsMatchResult {
  const { truck, load, driverHos } = options;

  // Base deterministic equipment and capacity check
  const baseMatch = evaluateTruckLoadMatch(truck, load);

  const hasGps = Boolean(
    truck.lastKnownLatitude &&
      truck.lastKnownLongitude &&
      truck.lastKnownLatitude !== 0 &&
      truck.lastKnownLongitude !== 0
  );

  let gpsFreshness: 'FRESH' | 'STALE' | 'UNKNOWN' = 'UNKNOWN';
  if (hasGps && truck.lastLocationTime) {
    gpsFreshness = isObservationStale(truck.lastLocationTime) ? 'STALE' : 'FRESH';
  }

  // Calculate straight-line deadhead distance to pickup if coordinates are available
  const originCoord = resolveCityCoordinates(`${load.originCity}, ${load.originState}`);
  let straightLineDistance = 0;

  if (hasGps && originCoord) {
    straightLineDistance = calculateGreatCircleDistanceMiles(
      truck.lastKnownLatitude!,
      truck.lastKnownLongitude!,
      originCoord.lat,
      originCoord.lon
    );
  }

  // Driver HOS feasibility check
  let driverHosFeasible = true;
  if (driverHos) {
    const requiredDrivingHours = (load.loadedMiles + straightLineDistance * 1.2) / 52;
    if (driverHos.drivingHoursRemaining < requiredDrivingHours && driverHos.drivingHoursRemaining < 4) {
      driverHosFeasible = false;
    }
  }

  const isCompatible = baseMatch.status === 'COMPATIBLE' || baseMatch.status === 'POTENTIAL_MATCH';

  // Telematics score calculation
  let telematicsScore = baseMatch.status === 'COMPATIBLE' ? 85 : baseMatch.status === 'POTENTIAL_MATCH' ? 65 : 20;

  if (isCompatible) {
    if (hasGps) {
      if (gpsFreshness === 'FRESH') {
        // Bonus for low straight-line deadhead
        if (straightLineDistance <= 50) telematicsScore = Math.min(100, telematicsScore + 15);
        else if (straightLineDistance <= 100) telematicsScore = Math.min(100, telematicsScore + 8);
        else if (straightLineDistance > 200) telematicsScore = Math.max(20, telematicsScore - 15);
      } else {
        // Minor penalty for stale GPS observation
        telematicsScore = Math.max(30, telematicsScore - 10);
      }
    }

    if (!driverHosFeasible) {
      telematicsScore = Math.max(10, telematicsScore - 30);
    }
  }

  let recommendationReason = isCompatible
    ? `Compatible equipment (${truck.equipmentType}). `
    : `Incompatible: ${baseMatch.blockers.join(', ')}. `;

  if (hasGps) {
    recommendationReason += `Position: ${straightLineDistance} mi estimated straight-line to pickup (${gpsFreshness} GPS). `;
  } else {
    recommendationReason += 'GPS location unavailable; using home base assumption. ';
  }

  if (driverHos) {
    recommendationReason += driverHosFeasible
      ? `Driver HOS has ${driverHos.drivingHoursRemaining.toFixed(1)}h driving remaining.`
      : `Driver HOS tight (${driverHos.drivingHoursRemaining.toFixed(1)}h driving remaining).`;
  }

  return {
    ...baseMatch,
    hasGpsLocation: hasGps,
    gpsFreshness,
    estimatedStraightLineDeadheadMiles: straightLineDistance,
    deadheadEstimateProvenance: hasGps ? 'GEOGRAPHIC_ESTIMATE' : 'USER_ASSUMPTION',
    telematicsSource: truck.telematicsSource || 'MANUAL',
    driverHosFeasible,
    telematicsScore,
    recommendationReason,
  };
}
