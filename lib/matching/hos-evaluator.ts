/**
 * Rush Dispatch — Deterministic HOS-Aware Truck-to-Load Matching Engine
 * 
 * Extends physical equipment and payload matching with real-time driver Hours of Service (HOS) evaluation:
 * - Equipment compatibility (Dry Van, Reefer, Flatbed, etc.)
 * - Payload capacity vs. load gross weight
 * - Truck operational status (AVAILABLE vs. DISPATCHED/MAINTENANCE)
 * - Driver assignment availability
 * - Driver remaining driving, duty window, and cycle hours
 * - Required 30-minute break & 10-hour rest feasibility
 * - Multi-shift trip feasibility
 * - Transparent missing/stale log handling (never silently rejects trucks)
 */

import { TruckUnit, LoadRecord } from "../types";
import { evaluateTruckLoadMatch, MatchEvaluationResult } from "./evaluator";
import { HosStatusResult } from "../hos/calculator";

export interface DriverWithHos {
  id: string;
  fullName: string;
  isAvailable: boolean;
  assignedTruckId?: string | null;
  hosStatus?: HosStatusResult | null;
}

export interface HosAwareMatchOptions {
  deadheadMiles?: number;
  averageSpeedMph?: number; // Standard US interstate commercial speed (default 52 mph)
  shipperLoadingHours?: number; // Dwell time at shipper (default 2h)
  receiverUnloadingHours?: number; // Dwell time at receiver (default 2h)
}

export interface HosAwareMatchResult extends MatchEvaluationResult {
  driverId?: string;
  driverName?: string;
  driverIsAvailable?: boolean;

  // HOS Classification
  hosStatus: "ELIGIBLE" | "CONDITIONAL" | "BLOCKED" | "UNKNOWN";
  overallRecommendation: "ELIGIBLE" | "CONDITIONAL" | "BLOCKED" | "UNKNOWN";

  // Trip Metrics
  totalTripMiles: number;
  estimatedDrivingHours: number;
  estimatedTotalTripHours: number;

  // Driver Allowances
  drivingHoursRemaining: number;
  dutyWindowHoursRemaining: number;
  cycleHoursRemaining: number;

  // Break & Rest Predictions
  requiresEnRouteBreak: boolean;
  requiresTenHourRest: boolean;
  requiresCycleRestart: boolean;

  // Warnings and Context
  warnings: string[];
  assumptions: string[];
  isSimulatedData: boolean;
  dataFreshness: "FRESH" | "STALE" | "MISSING";
}

/**
 * Deterministic HOS-Aware Truck & Driver Match Evaluator
 */
export function evaluateHosAwareTruckLoadMatch(
  truck: TruckUnit,
  load: LoadRecord,
  driver?: DriverWithHos | null,
  options: HosAwareMatchOptions = {}
): HosAwareMatchResult {
  // 1. First run deterministic physical & equipment checks
  const physicalMatch = evaluateTruckLoadMatch(truck, load);

  const reasons = [...physicalMatch.reasons];
  const blockers = [...physicalMatch.blockers];
  const warnings: string[] = [];
  const assumptions: string[] = [];

  const deadheadMiles = Math.max(0, options.deadheadMiles ?? 0);
  const totalTripMiles = Math.max(0, (load.loadedMiles || 0) + deadheadMiles);
  const avgSpeed = options.averageSpeedMph ?? 52;
  const loadingHours = options.shipperLoadingHours ?? 2.0;
  const unloadingHours = options.receiverUnloadingHours ?? 2.0;

  assumptions.push(`Estimated commercial driving speed: ${avgSpeed} mph`);
  assumptions.push(`Shipper/Receiver facility dwell allowance: ${loadingHours}h load + ${unloadingHours}h unload`);
  if (deadheadMiles > 0) {
    assumptions.push(`Deadhead repositioning: ${deadheadMiles} miles`);
  }

  // Calculate estimated driving time
  const estimatedDrivingHours = totalTripMiles > 0
    ? Math.round((totalTripMiles / avgSpeed) * 10) / 10
    : 0;
  const estimatedTotalTripHours = Math.round((estimatedDrivingHours + loadingHours + unloadingHours) * 10) / 10;

  // Default driver metrics
  let driverId: string | undefined = undefined;
  let driverName: string | undefined = undefined;
  let driverIsAvailable: boolean | undefined = undefined;
  let drivingHoursRemaining = 0;
  let dutyWindowHoursRemaining = 0;
  let cycleHoursRemaining = 0;
  let requiresEnRouteBreak = false;
  let requiresTenHourRest = false;
  let requiresCycleRestart = false;
  let isSimulatedData = false;
  let dataFreshness: "FRESH" | "STALE" | "MISSING" = "MISSING";
  let hosStatus: "ELIGIBLE" | "CONDITIONAL" | "BLOCKED" | "UNKNOWN" = "UNKNOWN";

  // 2. Evaluate Driver Availability & HOS
  if (!driver) {
    hosStatus = "UNKNOWN";
    warnings.push("No driver assigned to power unit. Assign a driver to verify Hours of Service readiness.");
  } else {
    driverId = driver.id;
    driverName = driver.fullName;
    driverIsAvailable = driver.isAvailable;

    if (!driver.isAvailable) {
      blockers.push(`Assigned driver ${driver.fullName} is currently marked UNAVAILABLE`);
      hosStatus = "BLOCKED";
    }

    const hos = driver.hosStatus;
    if (!hos || hos.dataFreshnessStatus === "MISSING") {
      hosStatus = "UNKNOWN";
      warnings.push(`No duty logs on record for driver ${driver.fullName}. HOS compliance cannot be verified.`);
    } else {
      isSimulatedData = hos.dataSource === "SIMULATED";
      dataFreshness = hos.dataFreshnessStatus;
      drivingHoursRemaining = hos.drivingHoursRemaining;
      dutyWindowHoursRemaining = hos.dutyWindowHoursRemaining;
      cycleHoursRemaining = hos.cycleHoursRemaining;

      if (dataFreshness === "STALE") {
        warnings.push(`Duty logs for driver ${driver.fullName} are STALE (>24h since last entry). Verify active status with driver.`);
      }

      if (isSimulatedData) {
        warnings.push("Simulated driver logs detected. Evaluation is for dispatch planning only and not certified ELD compliance.");
      }

      // Check for active violations or unavailability
      if (!driver.isAvailable) {
        hosStatus = "BLOCKED";
      } else if (!hos.isCompliant) {
        hosStatus = "BLOCKED";
        blockers.push(`Driver ${driver.fullName} has active HOS violations: ${hos.violations.join(", ")}`);
      } else if (drivingHoursRemaining === 0) {
        hosStatus = "BLOCKED";
        blockers.push(`Driver ${driver.fullName} has 0 driving hours remaining in current shift`);
      } else {
        // Driver has legal hours; evaluate feasibility against trip requirements
        reasons.push(`Driver ${driver.fullName} has ${drivingHoursRemaining}h driving, ${dutyWindowHoursRemaining}h window, ${cycleHoursRemaining}h cycle remaining`);

        // Check 30-minute break requirement
        if (estimatedDrivingHours > hos.hoursUntilBreakRequired && !hos.exceptionsApplied?.shortHaul) {
          requiresEnRouteBreak = true;
          reasons.push(`Requires 30-minute en-route break (${hos.hoursUntilBreakRequired}h until 8h driving limit)`);
        }

        // Check if trip exceeds current shift driving limit
        if (estimatedDrivingHours > drivingHoursRemaining) {
          requiresTenHourRest = true;
          if (estimatedDrivingHours > cycleHoursRemaining) {
            requiresCycleRestart = true;
            hosStatus = "CONDITIONAL";
            warnings.push(`Multi-day load (${totalTripMiles} mi, ~${estimatedDrivingHours}h driving) exceeds remaining cycle hours (${cycleHoursRemaining}h). Requires 34-hour restart.`);
          } else {
            hosStatus = "CONDITIONAL";
            reasons.push(`Multi-shift run: Trip requires ~${estimatedDrivingHours}h driving. Driver has ${drivingHoursRemaining}h in shift; will require 10-hour off-duty rest.`);
          }
        } else if (estimatedTotalTripHours > dutyWindowHoursRemaining) {
          requiresTenHourRest = true;
          hosStatus = "CONDITIONAL";
          reasons.push(`Shift window tight: Trip elapsed time (~${estimatedTotalTripHours}h) exceeds remaining 14h window (${dutyWindowHoursRemaining}h). Rest period needed.`);
        } else {
          // Can comfortably complete in single shift
          hosStatus = requiresEnRouteBreak ? "CONDITIONAL" : "ELIGIBLE";
          if (hosStatus === "ELIGIBLE") {
            reasons.push(`Feasible single-shift run: Trip driving time (${estimatedDrivingHours}h) fits within remaining shift hours (${drivingHoursRemaining}h).`);
          }
        }
      }
    }
  }

  // 3. Determine Overall Recommendation
  let overallRecommendation: "ELIGIBLE" | "CONDITIONAL" | "BLOCKED" | "UNKNOWN" = "ELIGIBLE";

  if (physicalMatch.status === "BLOCKED" || hosStatus === "BLOCKED") {
    overallRecommendation = "BLOCKED";
  } else if (physicalMatch.status === "NEEDS_VERIFICATION" || hosStatus === "UNKNOWN") {
    overallRecommendation = "UNKNOWN";
  } else if (hosStatus === "CONDITIONAL" || physicalMatch.status === "POTENTIAL_MATCH") {
    overallRecommendation = "CONDITIONAL";
  } else {
    overallRecommendation = "ELIGIBLE";
  }

  return {
    truckId: truck.id,
    driverId,
    driverName,
    driverIsAvailable,
    status: physicalMatch.status,
    hosStatus,
    overallRecommendation,
    totalTripMiles,
    estimatedDrivingHours,
    estimatedTotalTripHours,
    drivingHoursRemaining,
    dutyWindowHoursRemaining,
    cycleHoursRemaining,
    requiresEnRouteBreak,
    requiresTenHourRest,
    requiresCycleRestart,
    reasons,
    blockers,
    warnings,
    assumptions,
    isSimulatedData,
    dataFreshness,
  };
}

/**
 * Evaluates and ranks an entire fleet of trucks for a specific load using deterministic HOS matching.
 * Ranks by overall recommendation (ELIGIBLE > CONDITIONAL > UNKNOWN > BLOCKED) and net operating margin.
 */
export function rankFleetForLoadWithHos(
  trucks: TruckUnit[],
  load: LoadRecord,
  driversByTruckId: Record<string, DriverWithHos> = {},
  options: HosAwareMatchOptions = {}
): HosAwareMatchResult[] {
  const results = trucks.map((truck) => {
    const driver = truck.assignedDriverId
      ? driversByTruckId[truck.assignedDriverId] || null
      : Object.values(driversByTruckId).find((d) => d.assignedTruckId === truck.id) || null;
    return evaluateHosAwareTruckLoadMatch(truck, load, driver, options);
  });

  const priorityScore: Record<string, number> = {
    ELIGIBLE: 4,
    CONDITIONAL: 3,
    UNKNOWN: 2,
    BLOCKED: 1,
  };

  return results.sort((a, b) => {
    // 1. Sort by overall recommendation
    const scoreA = priorityScore[a.overallRecommendation] || 0;
    const scoreB = priorityScore[b.overallRecommendation] || 0;
    if (scoreA !== scoreB) {
      return scoreB - scoreA; // descending
    }

    // 2. Sort by driving hours remaining
    return b.drivingHoursRemaining - a.drivingHoursRemaining;
  });
}
