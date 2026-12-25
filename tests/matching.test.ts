import { describe, it, expect } from "vitest";
import { evaluateTruckLoadMatch } from "@/lib/matching/evaluator";
import { TruckUnit, LoadRecord } from "@/lib/types";

describe("Deterministic Truck-to-Load Matching Engine", () => {
  const baseTruck: TruckUnit = {
    id: "trk-101",
    unitNumber: "101",
    name: "Cascadia 101",
    truckType: "Semi Sleeper",
    equipmentType: "DRY_VAN",
    trailerType: "53ft Van",
    payloadCapacityLbs: 45000,
    currentLocationCity: "Chicago",
    currentLocationState: "IL",
    locationUpdatedAt: new Date().toISOString(),
    homeBaseCity: "Chicago",
    homeBaseState: "IL",
    status: "AVAILABLE",
    preferredRegions: ["Midwest"],
    maxDeadheadMiles: 150,
    fuelMpg: 6.5,
    fuelPricePerGallonDefault: 4.0,
    driverCostPerMile: 0.65,
    maintenanceCostPerMile: 0.2,
    insuranceCostPerMile: 0.18,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const baseLoad: LoadRecord = {
    id: "load-01",
    refNumber: "CHR-100",
    brokerName: "Jason",
    brokerageCompany: "CH Robinson",
    rawListingText: "Van load Chicago to Dallas",
    originCity: "Chicago",
    originState: "IL",
    destinationCity: "Dallas",
    destinationState: "TX",
    pickupDate: "2026-10-10",
    deliveryDate: "2026-10-11",
    equipmentRequired: "DRY_VAN",
    commodity: "Consumer goods",
    weightLbs: 42000,
    loadedMiles: 920,
    loadedMilesProvenance: "USER_PROVIDED",
    offeredRate: 2400,
    rateProvenance: "USER_PROVIDED",
    stopsCount: 2,
    status: "UNDER_REVIEW",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  it("marks a compatible truck as COMPATIBLE with verified reasons", () => {
    const result = evaluateTruckLoadMatch(baseTruck, baseLoad);
    expect(result.status).toBe("COMPATIBLE");
    expect(result.blockers.length).toBe(0);
    expect(result.reasons.length).toBeGreaterThanOrEqual(3);
  });

  it("blocks a truck with an equipment mismatch without hiding it behind scores", () => {
    const reeferLoad: LoadRecord = {
      ...baseLoad,
      equipmentRequired: "REEFER",
    };

    const result = evaluateTruckLoadMatch(baseTruck, reeferLoad);
    expect(result.status).toBe("BLOCKED");
    expect(result.blockers.some((b) => b.includes("Equipment blocker"))).toBe(true);
  });

  it("blocks an overweight load that exceeds truck payload capacity", () => {
    const overweightLoad: LoadRecord = {
      ...baseLoad,
      weightLbs: 48000, // Exceeds 45,000 lbs
    };

    const result = evaluateTruckLoadMatch(baseTruck, overweightLoad);
    expect(result.status).toBe("BLOCKED");
    expect(result.blockers.some((b) => b.includes("Overweight blocker"))).toBe(true);
  });

  it("blocks a truck that is under maintenance or currently in transit", () => {
    const busyTruck: TruckUnit = {
      ...baseTruck,
      status: "UNDER_MAINTENANCE",
    };

    const result = evaluateTruckLoadMatch(busyTruck, baseLoad);
    expect(result.status).toBe("BLOCKED");
    expect(result.blockers.some((b) => b.includes("UNDER_MAINTENANCE"))).toBe(true);
  });
});
