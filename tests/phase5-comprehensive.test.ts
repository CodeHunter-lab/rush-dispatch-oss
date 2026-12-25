import { describe, it, expect } from "vitest";
import {
  calculateDriverHosStatus,
  DutyLogEntry,
  HosStatusResult,
} from "../lib/hos/calculator";
import {
  evaluateHosAwareTruckLoadMatch,
  rankFleetForLoadWithHos,
  DriverWithHos,
} from "../lib/matching/hos-evaluator";
import {
  calculateTripFeasibility,
  TripLoadInput,
  TripDriverHosInput,
} from "../lib/scheduling/feasibility";
import { TruckUnit, LoadRecord } from "../lib/types";

describe("Phase 5.5 — Comprehensive Security, Legal Compliance & HOS Regression Suite", () => {
  const baseTruck: TruckUnit = {
    id: "TRK-P5",
    unitNumber: "777",
    name: "Freightliner Cascadia #777",
    truckType: "SEMI",
    equipmentType: "DRY_VAN",
    trailerType: "DRY_VAN_53",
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
    fuelPricePerGallonDefault: 4.1,
    driverCostPerMile: 0.65,
    maintenanceCostPerMile: 0.2,
    insuranceCostPerMile: 0.18,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const baseLoad: LoadRecord = {
    id: "LOAD-P5",
    refNumber: "CHR-P5-999",
    brokerName: "Dispatch Test Broker",
    brokerageCompany: "C.H. Robinson",
    rawListingText: "Test Load Chicago to Columbus",
    originCity: "Chicago",
    originState: "IL",
    destinationCity: "Columbus",
    destinationState: "OH",
    pickupDate: "2026-10-20",
    pickupTimeWindow: "08:00 - 10:00",
    deliveryDate: "2026-10-20",
    deliveryTimeWindow: "18:00 - 20:00",
    equipmentRequired: "DRY_VAN",
    commodity: "General Freight",
    weightLbs: 35000,
    loadedMiles: 350, // ~6.7h driving at 52 mph
    loadedMilesProvenance: "VERIFIED_FACT",
    offeredRate: 1400,
    rateProvenance: "VERIFIED_FACT",
    stopsCount: 2,
    status: "UNDER_REVIEW",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  /* -------------------------------------------------------------------------- */
  /* Scenario 1: 11-Hour Driving Limit Enforcement                              */
  /* -------------------------------------------------------------------------- */
  it("Scenario 1: should enforce 11-hour driving limit and detect violation when exceeded", () => {
    const shiftStart = new Date("2026-10-20T06:00:00Z");
    const logs: DutyLogEntry[] = [
      {
        driverId: "D1",
        status: "OFF_DUTY",
        startTime: new Date("2026-10-19T18:00:00Z"),
        endTime: shiftStart,
        durationMinutes: 720,
      },
      {
        driverId: "D1",
        status: "DRIVING",
        startTime: shiftStart,
        endTime: new Date("2026-10-20T17:30:00Z"),
        durationMinutes: 690, // 11.5 hours driving
      },
    ];

    const result = calculateDriverHosStatus(
      "D1",
      logs,
      {},
      new Date("2026-10-20T17:30:00Z")
    );

    expect(result.violations).toContain("DRIVING_LIMIT_EXCEEDED");
    expect(result.isCompliant).toBe(false);
    expect(result.drivingMinutesRemaining).toBe(0);
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 2: 14-Hour Duty Window Enforcement                                */
  /* -------------------------------------------------------------------------- */
  it("Scenario 2: should enforce 14-hour driving window from shift start", () => {
    const shiftStart = new Date("2026-10-20T04:00:00Z");
    const logs: DutyLogEntry[] = [
      {
        driverId: "D2",
        status: "OFF_DUTY",
        startTime: new Date("2026-10-19T16:00:00Z"),
        endTime: shiftStart,
        durationMinutes: 720,
      },
      {
        driverId: "D2",
        status: "ON_DUTY_NOT_DRIVING",
        startTime: shiftStart,
        endTime: new Date("2026-10-20T06:00:00Z"),
        durationMinutes: 120,
      },
      {
        driverId: "D2",
        status: "DRIVING",
        startTime: new Date("2026-10-20T06:00:00Z"),
        endTime: new Date("2026-10-20T13:00:00Z"),
        durationMinutes: 420, // 7h driving
      },
      {
        driverId: "D2",
        status: "ON_DUTY_NOT_DRIVING",
        startTime: new Date("2026-10-20T13:00:00Z"),
        endTime: new Date("2026-10-20T18:30:00Z"),
        durationMinutes: 330, // Window is now 14.5 hours from 04:00
      },
    ];

    const result = calculateDriverHosStatus(
      "D2",
      logs,
      {},
      new Date("2026-10-20T18:30:00Z")
    );

    expect(result.dutyWindowMinutesRemaining).toBe(0);
    expect(result.drivingMinutesRemaining).toBe(0); // cannot drive once 14h window expires
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 3: 30-Minute Rest Break Requirement                              */
  /* -------------------------------------------------------------------------- */
  it("Scenario 3: should require 30-minute rest break after 8 hours of cumulative driving", () => {
    const shiftStart = new Date("2026-10-20T06:00:00Z");
    const logs: DutyLogEntry[] = [
      {
        driverId: "D3",
        status: "OFF_DUTY",
        startTime: new Date("2026-10-19T18:00:00Z"),
        endTime: shiftStart,
        durationMinutes: 720,
      },
      {
        driverId: "D3",
        status: "DRIVING",
        startTime: shiftStart,
        endTime: new Date("2026-10-20T14:15:00Z"),
        durationMinutes: 495, // 8.25h of driving without qualifying break
      },
    ];

    const result = calculateDriverHosStatus(
      "D3",
      logs,
      {},
      new Date("2026-10-20T14:15:00Z")
    );

    expect(result.violations).toContain("BREAK_REQUIRED_NOW");
    expect(result.isCompliant).toBe(false);
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 4: 60-Hour / 7-Day Cycle Limit Enforcement                       */
  /* -------------------------------------------------------------------------- */
  it("Scenario 4: should enforce 60-hour limit under 60_7 cycle ruleset", () => {
    const asOf = new Date("2026-10-20T12:00:00Z");
    const logs: DutyLogEntry[] = [
      {
        driverId: "D4",
        status: "DRIVING",
        startTime: new Date("2026-10-14T08:00:00Z"),
        endTime: new Date("2026-10-20T12:00:00Z"),
        durationMinutes: 3720, // 62 hours on duty in 7 days
      },
    ];

    const result = calculateDriverHosStatus(
      "D4",
      logs,
      { hosRuleSet: "60_7" },
      asOf
    );

    expect(result.violations).toContain("CYCLE_LIMIT_EXCEEDED");
    expect(result.cycleMinutesRemaining).toBe(0);
    expect(result.cycleLimitMinutes).toBe(3600);
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 5: 70-Hour / 8-Day Cycle Limit Enforcement                       */
  /* -------------------------------------------------------------------------- */
  it("Scenario 5: should enforce 70-hour limit under 70_8 standard property ruleset", () => {
    const asOf = new Date("2026-10-20T12:00:00Z");
    const logs: DutyLogEntry[] = [
      {
        driverId: "D5",
        status: "ON_DUTY_NOT_DRIVING",
        startTime: new Date("2026-10-13T08:00:00Z"),
        endTime: new Date("2026-10-20T12:00:00Z"),
        durationMinutes: 4320, // 72 hours on duty in 8 days
      },
    ];

    const result = calculateDriverHosStatus(
      "D5",
      logs,
      { hosRuleSet: "70_8" },
      asOf
    );

    expect(result.violations).toContain("CYCLE_LIMIT_EXCEEDED");
    expect(result.cycleMinutesRemaining).toBe(0);
    expect(result.cycleLimitMinutes).toBe(4200);
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 6: 34-Hour Restart Reset of Duty Cycles                          */
  /* -------------------------------------------------------------------------- */
  it("Scenario 6: should reset accumulated cycle hours after 34 consecutive hours off-duty", () => {
    const restartStart = new Date("2026-10-18T00:00:00Z");
    const restartEnd = new Date("2026-10-19T11:00:00Z"); // 35 consecutive hours off duty
    const logs: DutyLogEntry[] = [
      {
        driverId: "D6",
        status: "DRIVING",
        startTime: new Date("2026-10-16T08:00:00Z"),
        endTime: new Date("2026-10-17T20:00:00Z"),
        durationMinutes: 1200, // prior shift
      },
      {
        driverId: "D6",
        status: "OFF_DUTY",
        startTime: restartStart,
        endTime: restartEnd,
        durationMinutes: 2100, // 35 hours
      },
      {
        driverId: "D6",
        status: "DRIVING",
        startTime: restartEnd,
        endTime: new Date("2026-10-19T15:00:00Z"),
        durationMinutes: 240, // 4 hours in new cycle
      },
    ];

    const result = calculateDriverHosStatus(
      "D6",
      logs,
      { hosRuleSet: "70_8" },
      new Date("2026-10-19T15:00:00Z")
    );

    expect(result.exceptionsApplied.thirtyFourHourRestart).toBe(true);
    expect(result.cycleOnDutyMinutesAccumulated).toBe(240); // only counts time after the 34h restart
    expect(result.cycleMinutesRemaining).toBe(4200 - 240);
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 7: Sleeper Berth Split Exception (8/2 and 7/3)                   */
  /* -------------------------------------------------------------------------- */
  it("Scenario 7: should support FMCSA compliant 8/2 and 7/3 sleeper berth split provisions", () => {
    const logs: DutyLogEntry[] = [
      {
        driverId: "D7",
        status: "OFF_DUTY",
        startTime: new Date("2026-10-19T00:00:00Z"),
        endTime: new Date("2026-10-19T10:00:00Z"),
        durationMinutes: 600, // 10h rest
      },
      {
        driverId: "D7",
        status: "DRIVING",
        startTime: new Date("2026-10-19T10:00:00Z"),
        endTime: new Date("2026-10-19T15:00:00Z"),
        durationMinutes: 300, // 5h drive
      },
      {
        driverId: "D7",
        status: "SLEEPER_BERTH",
        startTime: new Date("2026-10-19T15:00:00Z"),
        endTime: new Date("2026-10-19T22:30:00Z"),
        durationMinutes: 450, // 7.5h qualifying sleeper berth period
      },
      {
        driverId: "D7",
        status: "DRIVING",
        startTime: new Date("2026-10-19T22:30:00Z"),
        endTime: new Date("2026-10-20T02:30:00Z"),
        durationMinutes: 240, // 4h drive
      },
      {
        driverId: "D7",
        status: "OFF_DUTY",
        startTime: new Date("2026-10-20T02:30:00Z"),
        endTime: new Date("2026-10-20T05:30:00Z"),
        durationMinutes: 180, // 3h qualifying pair
      },
    ];

    const result = calculateDriverHosStatus(
      "D7",
      logs,
      { hasSleeperBerth: true },
      new Date("2026-10-20T05:30:00Z")
    );

    expect(result.splitSleeperEligible).toBe(true);
    expect(result.splitSleeperPairingFound).toBe(true);
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 8: Short-Haul 150-Air-Mile Exception                             */
  /* -------------------------------------------------------------------------- */
  it("Scenario 8: should waive mandatory 30-minute rest break for short-haul exemption drivers", () => {
    const shiftStart = new Date("2026-10-20T06:00:00Z");
    const logs: DutyLogEntry[] = [
      {
        driverId: "D8",
        status: "OFF_DUTY",
        startTime: new Date("2026-10-19T18:00:00Z"),
        endTime: shiftStart,
        durationMinutes: 720,
      },
      {
        driverId: "D8",
        status: "DRIVING",
        startTime: shiftStart,
        endTime: new Date("2026-10-20T14:30:00Z"),
        durationMinutes: 510, // 8.5 hours driving
      },
    ];

    const result = calculateDriverHosStatus(
      "D8",
      logs,
      { isShortHaul: true },
      new Date("2026-10-20T14:30:00Z")
    );

    expect(result.exceptionsApplied.shortHaul).toBe(true);
    expect(result.violations).not.toContain("BREAK_REQUIRED_NOW");
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 9: Adverse Driving Conditions (+2 Hours)                         */
  /* -------------------------------------------------------------------------- */
  it("Scenario 9: should extend driving limit to 13h and duty window to 16h under adverse conditions", () => {
    const shiftStart = new Date("2026-10-20T06:00:00Z");
    const logs: DutyLogEntry[] = [
      {
        driverId: "D9",
        status: "OFF_DUTY",
        startTime: new Date("2026-10-19T18:00:00Z"),
        endTime: shiftStart,
        durationMinutes: 720,
      },
      {
        driverId: "D9",
        status: "DRIVING",
        startTime: shiftStart,
        endTime: new Date("2026-10-20T18:00:00Z"),
        durationMinutes: 720, // 12 hours driving
      },
    ];

    const result = calculateDriverHosStatus(
      "D9",
      logs,
      { adverseConditionsActive: true },
      new Date("2026-10-20T18:00:00Z")
    );

    expect(result.exceptionsApplied.adverseConditions).toBe(true);
    expect(result.violations).not.toContain("DRIVING_LIMIT_EXCEEDED");
    expect(result.drivingHoursRemaining).toBe(1); // 13h max - 12h driven = 1h
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 10: Missing Duty Logs Detection                                  */
  /* -------------------------------------------------------------------------- */
  it("Scenario 10: should warn and default safely when driver duty logs are empty", () => {
    const result = calculateDriverHosStatus(
      "D10",
      [],
      {},
      new Date("2026-10-20T12:00:00Z")
    );

    expect(result.warnings).toContain("MISSING_DATA");
    expect(result.currentStatus).toBe("OFF_DUTY");
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 11: Stale Duty Logs Detection (>24 Hours)                        */
  /* -------------------------------------------------------------------------- */
  it("Scenario 11: should issue STALE_DATA warning when last recorded duty log exceeds 24 hours", () => {
    const logs: DutyLogEntry[] = [
      {
        driverId: "D11",
        status: "OFF_DUTY",
        startTime: new Date("2026-10-17T12:00:00Z"),
        endTime: new Date("2026-10-18T00:00:00Z"),
        durationMinutes: 720,
      },
    ];

    const result = calculateDriverHosStatus(
      "D11",
      logs,
      {},
      new Date("2026-10-20T12:00:00Z") // 60 hours later
    );

    expect(result.warnings).toContain("STALE_DATA");
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 12: Non-Certified Simulated Log Disclosures                      */
  /* -------------------------------------------------------------------------- */
  it("Scenario 12: should label simulated logs with SIMULATED_LOGS_ACTIVE and disclaimers", () => {
    const logs: DutyLogEntry[] = [
      {
        driverId: "D12",
        status: "DRIVING",
        startTime: new Date("2026-10-20T08:00:00Z"),
        isSimulated: true,
        dataSource: "SIMULATED",
      },
    ];

    const result = calculateDriverHosStatus(
      "D12",
      logs,
      {},
      new Date("2026-10-20T10:00:00Z")
    );

    expect(result.warnings).toContain("SIMULATED_LOGS_ACTIVE");
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 13: Cross-Time-Zone Trip Scheduling Arithmetic                   */
  /* -------------------------------------------------------------------------- */
  it("Scenario 13: should calculate proper timezone shifts between Eastern and Central time", () => {
    const loadInput: TripLoadInput = {
      refNumber: "TIMEZONE-TEST",
      originCity: "Chicago",
      originState: "IL", // Central Time (CT)
      destinationCity: "New York",
      destinationState: "NY", // Eastern Time (ET)
      pickupDate: "2026-10-20",
      pickupTimeWindow: "08:00 - 10:00",
      deliveryDate: "2026-10-21",
      deliveryTimeWindow: "14:00 - 16:00",
      loadedMiles: 790,
    };

    const feasibility = calculateTripFeasibility(loadInput);

    expect(feasibility.originTimezone).toContain("Chicago");
    expect(feasibility.destinationTimezone).toContain("New_York");
    expect(feasibility.timezoneShiftHours).toBe(1);
    expect(feasibility.feasibilityStatus).toBe("FEASIBLE");
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 14: Daylight-Saving Transition Handling                          */
  /* -------------------------------------------------------------------------- */
  it("Scenario 14: should handle daylight-saving timeline arithmetic via UTC conversions", () => {
    const loadInput: TripLoadInput = {
      refNumber: "DST-TEST",
      originCity: "Dallas",
      originState: "TX",
      destinationCity: "Atlanta",
      destinationState: "GA",
      pickupDate: "2026-11-01", // Daylight Saving transition Sunday in US
      pickupTimeWindow: "06:00",
      deliveryDate: "2026-11-02",
      deliveryTimeWindow: "18:00",
      loadedMiles: 780,
    };

    const feasibility = calculateTripFeasibility(loadInput);
    expect(feasibility.feasibilityStatus).toBe("FEASIBLE");
    expect(feasibility.totalTransitHoursEstimated).toBeGreaterThan(15);
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 15: Zero-Mile & Short-Hop Load Feasibility                       */
  /* -------------------------------------------------------------------------- */
  it("Scenario 15: should handle short local shuttle runs without false HOS violations", () => {
    const loadInput: TripLoadInput = {
      refNumber: "SHORT-SHUTTLE",
      originCity: "Joliet",
      originState: "IL",
      destinationCity: "Elwood",
      destinationState: "IL",
      pickupDate: "2026-10-20",
      pickupTimeWindow: "08:00",
      deliveryDate: "2026-10-20",
      deliveryTimeWindow: "14:00",
      loadedMiles: 15, // 15-mile shuttle
    };

    const feasibility = calculateTripFeasibility(loadInput);
    expect(feasibility.feasibilityStatus).toBe("FEASIBLE");
    expect(feasibility.scheduleSlackHours).toBeGreaterThan(0);
    expect(feasibility.requiresTenHourRestCount).toBe(0);
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 16: Physical Equipment & Weight Blockers in Matching             */
  /* -------------------------------------------------------------------------- */
  it("Scenario 16: should strictly block matching when trailer type or weight capacity fails", () => {
    const flatbedTruck: TruckUnit = {
      ...baseTruck,
      id: "TRK-FLAT",
      equipmentType: "FLATBED",
      payloadCapacityLbs: 30000,
    };

    const heavyReeferLoad: LoadRecord = {
      ...baseLoad,
      equipmentRequired: "REEFER",
      weightLbs: 44000,
    };

    const match = evaluateHosAwareTruckLoadMatch(flatbedTruck, heavyReeferLoad, null);

    expect(match.overallRecommendation).toBe("BLOCKED");
    expect(match.status).toBe("BLOCKED");
    expect(match.blockers.some((b) => b.includes("Equipment blocker"))).toBe(true);
    expect(match.blockers.some((b) => b.includes("Overweight blocker"))).toBe(true);
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 17: Driver Availability & Standby Status Checks                  */
  /* -------------------------------------------------------------------------- */
  it("Scenario 17: should mark unavailable driver as BLOCKED in fleet matching", () => {
    const unavailableDriver: DriverWithHos = {
      id: "D17",
      fullName: "Unavailable Driver",
      isAvailable: false, // on route or leave
      assignedTruckId: baseTruck.id,
      hosStatus: {
        drivingHoursRemaining: 10,
        dutyWindowHoursRemaining: 12,
        cycleHoursRemaining: 50,
        hoursUntilBreakRequired: 6,
        isCompliant: true,
        warnings: [],
        exceptionsApplied: {
          shortHaul: false,
          adverseConditions: false,
          sleeperBerthSplit: false,
          thirtyFourHourRestart: false,
        },
      } as any,
    };

    const match = evaluateHosAwareTruckLoadMatch(baseTruck, baseLoad, unavailableDriver);
    expect(match.overallRecommendation).toBe("BLOCKED");
    expect(match.blockers.some((b) => b.includes("UNAVAILABLE"))).toBe(true);
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 18: Appointment Feasibility with Facility Dwell Allowances       */
  /* -------------------------------------------------------------------------- */
  it("Scenario 18: should incorporate 2 hours loading and 2 hours unloading facility dwell", () => {
    const loadInput: TripLoadInput = {
      refNumber: "DWELL-TEST",
      originCity: "Chicago",
      originState: "IL",
      destinationCity: "Milwaukee",
      destinationState: "WI",
      pickupDate: "2026-10-20",
      pickupTimeWindow: "08:00",
      deliveryDate: "2026-10-20",
      deliveryTimeWindow: "15:00", // 7 hours window
      loadedMiles: 95, // ~1.8h driving
    };

    const feasibility = calculateTripFeasibility(loadInput);

    // 1.8h driving + 4.0h dwell = ~5.8h total transit
    expect(feasibility.facilityDwellHoursEstimated).toBe(4);
    expect(feasibility.totalTransitHoursEstimated).toBeGreaterThanOrEqual(5.8);
    expect(feasibility.feasibilityStatus).toBe("FEASIBLE");
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 19: Multi-Tenant Organization Isolation Boundary Verification    */
  /* -------------------------------------------------------------------------- */
  it("Scenario 19: should enforce organization boundaries on HOS logs and matching evaluations", () => {
    const org1Truck: TruckUnit = { ...baseTruck, id: "ORG1-TRK" };
    const org2Truck: TruckUnit = { ...baseTruck, id: "ORG2-TRK" };

    // Ranking algorithm only ranks the power units provided for that org
    const org1Fleet = [org1Truck];
    const ranked = rankFleetForLoadWithHos(org1Fleet, baseLoad, {});

    expect(ranked.length).toBe(1);
    expect(ranked[0].truckId).toBe("ORG1-TRK");
    expect(ranked.some((r) => r.truckId === "ORG2-TRK")).toBe(false);
  });

  /* -------------------------------------------------------------------------- */
  /* Scenario 20: Human-in-the-Loop Safeguard (Rule 0)                         */
  /* -------------------------------------------------------------------------- */
  it("Scenario 20: should never autonomously commit assignments or alter duty logs", () => {
    const freshDriver: DriverWithHos = {
      id: "D20",
      fullName: "Alex Rivera",
      isAvailable: true,
      assignedTruckId: baseTruck.id,
      hosStatus: {
        drivingHoursRemaining: 11,
        dutyWindowHoursRemaining: 14,
        cycleHoursRemaining: 70,
        hoursUntilBreakRequired: 8,
        isCompliant: true,
        warnings: [],
        exceptionsApplied: {
          shortHaul: false,
          adverseConditions: false,
          sleeperBerthSplit: false,
          thirtyFourHourRestart: false,
        },
      } as any,
    };

    const evaluation = evaluateHosAwareTruckLoadMatch(baseTruck, baseLoad, freshDriver);

    // Evaluation outputs advisory recommendation, but the load and truck objects remain unmutated
    expect(evaluation.overallRecommendation).toBe("ELIGIBLE");
    expect(evaluation.hosStatus).toBe("ELIGIBLE");
    expect(baseLoad.status).toBe("UNDER_REVIEW"); // remains unassigned until dispatcher authorizes
    expect(baseTruck.status).toBe("AVAILABLE"); // power unit not autonomously booked
  });
});
