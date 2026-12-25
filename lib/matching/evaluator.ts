import { TruckUnit, LoadRecord } from "../types";

export interface MatchEvaluationResult {
  truckId: string;
  status: "COMPATIBLE" | "POTENTIAL_MATCH" | "BLOCKED" | "NEEDS_VERIFICATION";
  reasons: string[];
  blockers: string[];
}

/**
 * Deterministic Truck-to-Load Matching Evaluator
 * Evaluates physical equipment, weight capacity, and truck availability without AI hallucination.
 */
export function evaluateTruckLoadMatch(
  truck: TruckUnit,
  load: LoadRecord
): MatchEvaluationResult {
  const reasons: string[] = [];
  const blockers: string[] = [];

  // 1. Equipment compatibility
  if (truck.equipmentType === load.equipmentRequired) {
    reasons.push(`Equipment match: ${truck.equipmentType}`);
  } else {
    blockers.push(
      `Equipment blocker: Truck is ${truck.equipmentType}, load requires ${load.equipmentRequired}`
    );
  }

  // 2. Weight capacity
  if (truck.payloadCapacityLbs >= load.weightLbs) {
    reasons.push(
      `Payload capacity OK: ${truck.payloadCapacityLbs} lbs >= ${load.weightLbs} lbs`
    );
  } else {
    blockers.push(
      `Overweight blocker: Load is ${load.weightLbs} lbs, exceeds truck capacity ${truck.payloadCapacityLbs} lbs`
    );
  }

  // 3. Availability check
  if (truck.status === "AVAILABLE") {
    reasons.push("Truck unit is AVAILABLE for dispatch");
  } else {
    blockers.push(`Truck is currently in '${truck.status}' status`);
  }

  // 4. Missing critical data check
  if (load.loadedMiles <= 0 || !load.originCity || !load.destinationCity) {
    blockers.push("Missing critical route information on load");
  }

  let status: "COMPATIBLE" | "POTENTIAL_MATCH" | "BLOCKED" | "NEEDS_VERIFICATION" = "COMPATIBLE";

  if (blockers.length > 0) {
    status = "BLOCKED";
  } else if (reasons.length < 3) {
    status = "POTENTIAL_MATCH";
  }

  return {
    truckId: truck.id,
    status,
    reasons,
    blockers,
  };
}

// Re-export HOS-aware extensions
export * from "./hos-evaluator";

