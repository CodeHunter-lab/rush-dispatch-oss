import { describe, it, expect } from "vitest";
import {
  evaluateHosAwareTruckLoadMatch,
  rankFleetForLoadWithHos,
  DriverWithHos,
} from "../lib/matching/hos-evaluator";
import { TruckUnit, LoadRecord } from "../lib/types";

describe("Phase 5.2 — Deterministic HOS-Aware Truck-to-Load Matching Engine", () => {
  const baseTruck: TruckUnit = {
    id: "TRK-101",
    unitNumber: "101",
    name: "Freightliner Cascadia #101",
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
    id: "LOAD-500",
    refNumber: "CHR-5001",
    brokerName: "John Doe",
    brokerageCompany: "C.H. Robinson",
    rawListingText: "Dry van load Chicago to Indianapolis",
    originCity: "Chicago",
    originState: "IL",
    destinationCity: "Indianapolis",
    destinationState: "IN",
    pickupDate: "2026-10-19",
    deliveryDate: "2026-10-19",
    equipmentRequired: "DRY_VAN",
    commodity: "Consumer Goods",
    weightLbs: 38000,
    loadedMiles: 185, // ~3.6 hours driving at 52 mph
    loadedMilesProvenance: "VERIFIED_FACT",
    offeredRate: 850,
    rateProvenance: "VERIFIED_FACT",
    stopsCount: 2,
    status: "UNDER_REVIEW",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  /* -------------------------------------------------------------------------- */
  /* 1. PHYSICAL & EQUIPMENT COMPLIANCE PRESERVATION                             */
  /* -------------------------------------------------------------------------- */
  describe("Physical & Equipment Compatibility Preservation", () => {
    it("should mark BLOCKED if truck equipment does not match load requirement", () => {
      const reeferLoad: LoadRecord = {
        ...baseLoad,
        equipmentRequired: "REEFER",
      };

      const result = evaluateHosAwareTruckLoadMatch(baseTruck, reeferLoad, null);

      expect(result.status).toBe("BLOCKED");
      expect(result.overallRecommendation).toBe("BLOCKED");
      expect(result.blockers.some((b) => b.includes("Equipment blocker"))).toBe(true);
    });

    it("should mark BLOCKED if load weight exceeds truck payload capacity", () => {
      const heavyLoad: LoadRecord = {
        ...baseLoad,
        weightLbs: 48000, // exceeds 45,000 lbs
      };

      const result = evaluateHosAwareTruckLoadMatch(baseTruck, heavyLoad, null);

      expect(result.status).toBe("BLOCKED");
      expect(result.overallRecommendation).toBe("BLOCKED");
      expect(result.blockers.some((b) => b.includes("Overweight blocker"))).toBe(true);
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 2. DRIVER ASSIGNMENT & HOS READINESS                                       */
  /* -------------------------------------------------------------------------- */
  describe("Driver Assignment and HOS Feasibility", () => {
    it("should classify recommendation as ELIGIBLE when driver has full HOS for a single shift", () => {
      const driver: DriverWithHos = {
        id: "DRV-01",
        fullName: "Alex Miller",
        isAvailable: true,
        assignedTruckId: baseTruck.id,
        hosStatus: {
          driverId: "DRV-01",
          asOfTime: new Date().toISOString(),
          currentStatus: "OFF_DUTY",
          isStatusActive: true,
          drivingMinutesRemaining: 11 * 60, // 11 hours
          drivingHoursRemaining: 11,
          dutyWindowMinutesRemaining: 14 * 60,
          dutyWindowHoursRemaining: 14,
          cycleMinutesRemaining: 70 * 60,
          cycleHoursRemaining: 70,
          cycleLimitMinutes: 70 * 60,
          cycleOnDutyMinutesAccumulated: 0,
          minutesUntilBreakRequired: 8 * 60,
          hoursUntilBreakRequired: 8,
          shiftDrivingMinutes: 0,
          shiftOnDutyMinutes: 0,
          splitSleeperEligible: true,
          splitSleeperPairingFound: false,
          splitPeriods: [],
          exceptionsApplied: {
            shortHaul: false,
            adverseConditions: false,
            sleeperBerthSplit: false,
            thirtyFourHourRestart: false,
          },
          isCompliant: true,
          violations: [],
          warnings: [],
          explanations: [],
          dataSource: "MANUAL",
          isEldCertified: false,
          dataFreshnessStatus: "FRESH",
        },
      };

      const result = evaluateHosAwareTruckLoadMatch(baseTruck, baseLoad, driver);

      expect(result.overallRecommendation).toBe("ELIGIBLE");
      expect(result.hosStatus).toBe("ELIGIBLE");
      expect(result.requiresTenHourRest).toBe(false);
      expect(result.requiresEnRouteBreak).toBe(false);
      expect(result.estimatedDrivingHours).toBeCloseTo(3.6, 1);
    });

    it("should classify recommendation as CONDITIONAL when trip requires an en-route 30-min break", () => {
      // 550 miles at 52 mph = ~10.6 hours driving
      const longRun: LoadRecord = {
        ...baseLoad,
        loadedMiles: 550,
      };

      const driver: DriverWithHos = {
        id: "DRV-02",
        fullName: "Marcus Vance",
        isAvailable: true,
        assignedTruckId: baseTruck.id,
        hosStatus: {
          driverId: "DRV-02",
          asOfTime: new Date().toISOString(),
          currentStatus: "DRIVING",
          isStatusActive: true,
          drivingMinutesRemaining: 11 * 60,
          drivingHoursRemaining: 11,
          dutyWindowMinutesRemaining: 14 * 60,
          dutyWindowHoursRemaining: 14,
          cycleMinutesRemaining: 50 * 60,
          cycleHoursRemaining: 50,
          cycleLimitMinutes: 70 * 60,
          cycleOnDutyMinutesAccumulated: 20 * 60,
          minutesUntilBreakRequired: 5 * 60, // 5 hours until 30m break
          hoursUntilBreakRequired: 5,
          shiftDrivingMinutes: 3 * 60,
          shiftOnDutyMinutes: 3 * 60,
          splitSleeperEligible: true,
          splitSleeperPairingFound: false,
          splitPeriods: [],
          exceptionsApplied: {
            shortHaul: false,
            adverseConditions: false,
            sleeperBerthSplit: false,
            thirtyFourHourRestart: false,
          },
          isCompliant: true,
          violations: [],
          warnings: [],
          explanations: [],
          dataSource: "MANUAL",
          isEldCertified: false,
          dataFreshnessStatus: "FRESH",
        },
      };

      const result = evaluateHosAwareTruckLoadMatch(baseTruck, longRun, driver);

      expect(result.overallRecommendation).toBe("CONDITIONAL");
      expect(result.hosStatus).toBe("CONDITIONAL");
      expect(result.requiresEnRouteBreak).toBe(true);
      expect(result.reasons.some((r) => r.includes("30-minute en-route break"))).toBe(true);
    });

    it("should classify recommendation as CONDITIONAL when multi-shift trip requires a 10-hour rest period", () => {
      // 950 miles at 52 mph = ~18.3 hours driving (exceeds single 11h driving shift)
      const multiDayRun: LoadRecord = {
        ...baseLoad,
        loadedMiles: 950,
      };

      const driver: DriverWithHos = {
        id: "DRV-03",
        fullName: "Sarah Jenkins",
        isAvailable: true,
        assignedTruckId: baseTruck.id,
        hosStatus: {
          driverId: "DRV-03",
          asOfTime: new Date().toISOString(),
          currentStatus: "OFF_DUTY",
          isStatusActive: true,
          drivingMinutesRemaining: 11 * 60,
          drivingHoursRemaining: 11,
          dutyWindowMinutesRemaining: 14 * 60,
          dutyWindowHoursRemaining: 14,
          cycleMinutesRemaining: 60 * 60,
          cycleHoursRemaining: 60,
          cycleLimitMinutes: 70 * 60,
          cycleOnDutyMinutesAccumulated: 10 * 60,
          minutesUntilBreakRequired: 8 * 60,
          hoursUntilBreakRequired: 8,
          shiftDrivingMinutes: 0,
          shiftOnDutyMinutes: 0,
          splitSleeperEligible: true,
          splitSleeperPairingFound: false,
          splitPeriods: [],
          exceptionsApplied: {
            shortHaul: false,
            adverseConditions: false,
            sleeperBerthSplit: false,
            thirtyFourHourRestart: false,
          },
          isCompliant: true,
          violations: [],
          warnings: [],
          explanations: [],
          dataSource: "MANUAL",
          isEldCertified: false,
          dataFreshnessStatus: "FRESH",
        },
      };

      const result = evaluateHosAwareTruckLoadMatch(baseTruck, multiDayRun, driver);

      expect(result.overallRecommendation).toBe("CONDITIONAL");
      expect(result.requiresTenHourRest).toBe(true);
      expect(result.reasons.some((r) => r.includes("Multi-shift run"))).toBe(true);
    });

    it("should mark BLOCKED if assigned driver has active HOS violations or 0 hours remaining", () => {
      const exhaustedDriver: DriverWithHos = {
        id: "DRV-04",
        fullName: "Dave K.",
        isAvailable: true,
        assignedTruckId: baseTruck.id,
        hosStatus: {
          driverId: "DRV-04",
          asOfTime: new Date().toISOString(),
          currentStatus: "ON_DUTY_NOT_DRIVING",
          isStatusActive: true,
          drivingMinutesRemaining: 0, // 0 hours left!
          drivingHoursRemaining: 0,
          dutyWindowMinutesRemaining: 0,
          dutyWindowHoursRemaining: 0,
          cycleMinutesRemaining: 5 * 60,
          cycleHoursRemaining: 5,
          cycleLimitMinutes: 70 * 60,
          cycleOnDutyMinutesAccumulated: 65 * 60,
          minutesUntilBreakRequired: 0,
          hoursUntilBreakRequired: 0,
          shiftDrivingMinutes: 11 * 60,
          shiftOnDutyMinutes: 14 * 60,
          splitSleeperEligible: true,
          splitSleeperPairingFound: false,
          splitPeriods: [],
          exceptionsApplied: {
            shortHaul: false,
            adverseConditions: false,
            sleeperBerthSplit: false,
            thirtyFourHourRestart: false,
          },
          isCompliant: false,
          violations: ["DRIVING_LIMIT_EXCEEDED", "DUTY_WINDOW_EXCEEDED"],
          warnings: [],
          explanations: ["11-hour driving limit exceeded"],
          dataSource: "MANUAL",
          isEldCertified: false,
          dataFreshnessStatus: "FRESH",
        },
      };

      const result = evaluateHosAwareTruckLoadMatch(baseTruck, baseLoad, exhaustedDriver);

      expect(result.overallRecommendation).toBe("BLOCKED");
      expect(result.hosStatus).toBe("BLOCKED");
      expect(result.blockers.some((b) => b.includes("HOS violation"))).toBe(true);
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 3. MISSING & UNASSIGNED DRIVER HANDLING                                     */
  /* -------------------------------------------------------------------------- */
  describe("Missing & Unassigned Driver Handling", () => {
    it("should mark recommendation as UNKNOWN (not silently BLOCKED) when no driver is assigned to truck", () => {
      const result = evaluateHosAwareTruckLoadMatch(baseTruck, baseLoad, null);

      expect(result.status).toBe("COMPATIBLE"); // Physical truck is compatible
      expect(result.hosStatus).toBe("UNKNOWN"); // HOS is unknown
      expect(result.overallRecommendation).toBe("UNKNOWN");
      expect(result.warnings.some((w) => w.includes("No driver assigned"))).toBe(true);
    });

    it("should mark recommendation as UNKNOWN when driver duty logs are missing", () => {
      const driverNoLogs: DriverWithHos = {
        id: "DRV-05",
        fullName: "New Driver",
        isAvailable: true,
        assignedTruckId: baseTruck.id,
        hosStatus: null, // missing logs
      };

      const result = evaluateHosAwareTruckLoadMatch(baseTruck, baseLoad, driverNoLogs);

      expect(result.overallRecommendation).toBe("UNKNOWN");
      expect(result.warnings.some((w) => w.includes("No duty logs on record"))).toBe(true);
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 4. DETERMINISTIC FLEET RANKING                                             */
  /* -------------------------------------------------------------------------- */
  describe("Fleet Ranking with HOS", () => {
    it("should rank ELIGIBLE trucks ahead of CONDITIONAL, UNKNOWN, and BLOCKED units", () => {
      const truckEligible: TruckUnit = { ...baseTruck, id: "TRK-ELIGIBLE", unitNumber: "101" };
      const truckConditional: TruckUnit = { ...baseTruck, id: "TRK-CONDITIONAL", unitNumber: "102" };
      const truckUnknown: TruckUnit = { ...baseTruck, id: "TRK-UNKNOWN", unitNumber: "103" };
      const truckBlocked: TruckUnit = { ...baseTruck, id: "TRK-BLOCKED", unitNumber: "104", equipmentType: "FLATBED" };

      const driversByTruckId: Record<string, DriverWithHos> = {
        "TRK-ELIGIBLE": {
          id: "DRV-ELIGIBLE",
          fullName: "Eligible Driver",
          isAvailable: true,
          assignedTruckId: "TRK-ELIGIBLE",
          hosStatus: {
            driverId: "DRV-ELIGIBLE",
            asOfTime: new Date().toISOString(),
            currentStatus: "OFF_DUTY",
            isStatusActive: true,
            drivingMinutesRemaining: 11 * 60,
            drivingHoursRemaining: 11,
            dutyWindowMinutesRemaining: 14 * 60,
            dutyWindowHoursRemaining: 14,
            cycleMinutesRemaining: 70 * 60,
            cycleHoursRemaining: 70,
            cycleLimitMinutes: 70 * 60,
            cycleOnDutyMinutesAccumulated: 0,
            minutesUntilBreakRequired: 8 * 60,
            hoursUntilBreakRequired: 8,
            shiftDrivingMinutes: 0,
            shiftOnDutyMinutes: 0,
            splitSleeperEligible: true,
            splitSleeperPairingFound: false,
            splitPeriods: [],
            exceptionsApplied: {
              shortHaul: false,
              adverseConditions: false,
              sleeperBerthSplit: false,
              thirtyFourHourRestart: false,
            },
            isCompliant: true,
            violations: [],
            warnings: [],
            explanations: [],
            dataSource: "MANUAL",
            isEldCertified: false,
            dataFreshnessStatus: "FRESH",
          },
        },
        "TRK-CONDITIONAL": {
          id: "DRV-CONDITIONAL",
          fullName: "Conditional Driver",
          isAvailable: true,
          assignedTruckId: "TRK-CONDITIONAL",
          hosStatus: {
            driverId: "DRV-CONDITIONAL",
            asOfTime: new Date().toISOString(),
            currentStatus: "DRIVING",
            isStatusActive: true,
            drivingMinutesRemaining: 2 * 60, // only 2h left, requires 10h rest for 3.6h run
            drivingHoursRemaining: 2,
            dutyWindowMinutesRemaining: 3 * 60,
            dutyWindowHoursRemaining: 3,
            cycleMinutesRemaining: 40 * 60,
            cycleHoursRemaining: 40,
            cycleLimitMinutes: 70 * 60,
            cycleOnDutyMinutesAccumulated: 30 * 60,
            minutesUntilBreakRequired: 2 * 60,
            hoursUntilBreakRequired: 2,
            shiftDrivingMinutes: 9 * 60,
            shiftOnDutyMinutes: 11 * 60,
            splitSleeperEligible: true,
            splitSleeperPairingFound: false,
            splitPeriods: [],
            exceptionsApplied: {
              shortHaul: false,
              adverseConditions: false,
              sleeperBerthSplit: false,
              thirtyFourHourRestart: false,
            },
            isCompliant: true,
            violations: [],
            warnings: [],
            explanations: [],
            dataSource: "MANUAL",
            isEldCertified: false,
            dataFreshnessStatus: "FRESH",
          },
        },
      };

      const ranked = rankFleetForLoadWithHos(
        [truckBlocked, truckUnknown, truckConditional, truckEligible],
        baseLoad,
        driversByTruckId
      );

      expect(ranked[0].truckId).toBe("TRK-ELIGIBLE");
      expect(ranked[0].overallRecommendation).toBe("ELIGIBLE");

      expect(ranked[1].truckId).toBe("TRK-CONDITIONAL");
      expect(ranked[1].overallRecommendation).toBe("CONDITIONAL");

      expect(ranked[2].truckId).toBe("TRK-UNKNOWN");
      expect(ranked[2].overallRecommendation).toBe("UNKNOWN");

      expect(ranked[3].truckId).toBe("TRK-BLOCKED");
      expect(ranked[3].overallRecommendation).toBe("BLOCKED");
    });
  });
});
