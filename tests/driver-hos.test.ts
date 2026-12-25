import { describe, it, expect } from "vitest";
import {
  calculateDriverHosStatus,
  validateDutyStatusSequence,
  DutyLogEntry,
  DriverHosConfig,
} from "../lib/hos/calculator";

describe("Phase 5.1 — Deterministic Driver Hours of Service (HOS) Engine", () => {
  const driverId = "DRV-TEST-001";

  // Helper to construct ISO dates relative to a base time
  function makeTime(base: Date, offsetHours: number): Date {
    return new Date(base.getTime() + offsetHours * 60 * 60 * 1000);
  }

  /* -------------------------------------------------------------------------- */
  /* 1. 11-HOUR DRIVING LIMIT                                                    */
  /* -------------------------------------------------------------------------- */
  describe("11-Hour Driving Limit (49 CFR 395.3(a)(3)(i))", () => {
    it("should allow up to 11 hours of driving following 10 consecutive hours off duty", () => {
      const base = new Date("2026-10-18T00:00:00Z");
      const logs: DutyLogEntry[] = [
        {
          driverId,
          status: "OFF_DUTY",
          startTime: base,
          endTime: makeTime(base, 10), // 10h rest
        },
        {
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, 10),
          endTime: makeTime(base, 16), // 6h driving
        },
      ];

      const asOf = makeTime(base, 16);
      const res = calculateDriverHosStatus(driverId, logs, {}, asOf);

      expect(res.shiftDrivingMinutes).toBe(6 * 60);
      expect(res.drivingMinutesRemaining).toBe(5 * 60); // 11h - 6h = 5h
      expect(res.drivingHoursRemaining).toBe(5);
      expect(res.isCompliant).toBe(true);
      expect(res.violations).not.toContain("DRIVING_LIMIT_EXCEEDED");
    });

    it("should flag DRIVING_LIMIT_EXCEEDED when driving exceeds 11 hours", () => {
      const base = new Date("2026-10-18T00:00:00Z");
      const logs: DutyLogEntry[] = [
        {
          driverId,
          status: "OFF_DUTY",
          startTime: base,
          endTime: makeTime(base, 10),
        },
        {
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, 10),
          endTime: makeTime(base, 21.5), // 11.5 hours driving!
        },
      ];

      const asOf = makeTime(base, 21.5);
      const res = calculateDriverHosStatus(driverId, logs, {}, asOf);

      expect(res.drivingMinutesRemaining).toBe(0);
      expect(res.isCompliant).toBe(false);
      expect(res.violations).toContain("DRIVING_LIMIT_EXCEEDED");
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 2. 14-HOUR DRIVING WINDOW                                                   */
  /* -------------------------------------------------------------------------- */
  describe("14-Hour Driving Window (49 CFR 395.3(a)(2))", () => {
    it("should calculate remaining duty window starting from first on-duty activity", () => {
      const base = new Date("2026-10-18T00:00:00Z");
      const logs: DutyLogEntry[] = [
        {
          driverId,
          status: "OFF_DUTY",
          startTime: base,
          endTime: makeTime(base, 10),
        },
        {
          driverId,
          status: "ON_DUTY_NOT_DRIVING", // Loading at shipper
          startTime: makeTime(base, 10),
          endTime: makeTime(base, 12), // 2 hours
        },
        {
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, 12),
          endTime: makeTime(base, 16), // 4 hours driving
        },
      ];

      // As of 16:00, 6 hours elapsed out of 14-hour window
      const asOf = makeTime(base, 16);
      const res = calculateDriverHosStatus(driverId, logs, {}, asOf);

      expect(res.dutyWindowMinutesRemaining).toBe(8 * 60); // 14h - 6h = 8h
      expect(res.dutyWindowHoursRemaining).toBe(8);
      expect(res.violations).not.toContain("DUTY_WINDOW_EXCEEDED");
    });

    it("should flag DUTY_WINDOW_EXCEEDED if 14 hours have elapsed even with driving hours remaining", () => {
      const base = new Date("2026-10-18T00:00:00Z");
      const logs: DutyLogEntry[] = [
        {
          driverId,
          status: "OFF_DUTY",
          startTime: base,
          endTime: makeTime(base, 10),
        },
        {
          driverId,
          status: "ON_DUTY_NOT_DRIVING",
          startTime: makeTime(base, 10),
          endTime: makeTime(base, 12),
        },
        {
          driverId,
          status: "OFF_DUTY", // Standard off-duty does NOT extend 14h window
          startTime: makeTime(base, 12),
          endTime: makeTime(base, 18), // 6h off duty
        },
        {
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, 18),
          endTime: makeTime(base, 25), // 7h driving (total 7h driving, but 15 hours since shift start at 10:00)
        },
      ];

      const asOf = makeTime(base, 25);
      const res = calculateDriverHosStatus(driverId, logs, {}, asOf);

      expect(res.violations).toContain("DUTY_WINDOW_EXCEEDED");
      expect(res.dutyWindowMinutesRemaining).toBe(0);
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 3. 30-MINUTE BREAK REQUIREMENT                                              */
  /* -------------------------------------------------------------------------- */
  describe("30-Minute Rest Break Requirement (49 CFR 395.3(a)(3)(ii))", () => {
    it("should enforce a 30-minute break after 8 cumulative hours of driving", () => {
      const base = new Date("2026-10-18T00:00:00Z");
      const logs: DutyLogEntry[] = [
        {
          driverId,
          status: "OFF_DUTY",
          startTime: base,
          endTime: makeTime(base, 10),
        },
        {
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, 10),
          endTime: makeTime(base, 18.25), // 8.25 consecutive hours driving without 30m break!
        },
      ];

      const asOf = makeTime(base, 18.25);
      const res = calculateDriverHosStatus(driverId, logs, {}, asOf);

      expect(res.violations).toContain("BREAK_REQUIRED_NOW");
      expect(res.minutesUntilBreakRequired).toBe(0);
    });

    it("should satisfy the 30-minute break with qualifying non-driving period", () => {
      const base = new Date("2026-10-18T00:00:00Z");
      const logs: DutyLogEntry[] = [
        {
          driverId,
          status: "OFF_DUTY",
          startTime: base,
          endTime: makeTime(base, 10),
        },
        {
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, 10),
          endTime: makeTime(base, 15), // 5 hours driving
        },
        {
          driverId,
          status: "ON_DUTY_NOT_DRIVING", // 30-min break at fuel island
          startTime: makeTime(base, 15),
          endTime: makeTime(base, 15.6), // 36 minutes
        },
        {
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, 15.6),
          endTime: makeTime(base, 17.6), // 2 hours driving
        },
      ];

      const asOf = makeTime(base, 17.6);
      const res = calculateDriverHosStatus(driverId, logs, {}, asOf);

      // Driven 2h since break, so 6h remaining before next required break
      expect(res.violations).not.toContain("BREAK_REQUIRED_NOW");
      expect(res.hoursUntilBreakRequired).toBe(6);
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 4. 60-HOUR / 7-DAY & 70-HOUR / 8-DAY CYCLE LIMITS                          */
  /* -------------------------------------------------------------------------- */
  describe("Cycle Limits (49 CFR 395.3(b))", () => {
    it("should accurately accumulate on-duty time across rolling 8-day cycle for 70/8 rule", () => {
      const base = new Date("2026-10-10T00:00:00Z");
      const logs: DutyLogEntry[] = [];

      // 6 days of 10 hours on-duty = 60 hours accumulated
      for (let day = 0; day < 6; day++) {
        logs.push({
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, day * 24 + 10),
          endTime: makeTime(base, day * 24 + 20),
        });
      }

      const asOf = makeTime(base, 6 * 24);
      const res = calculateDriverHosStatus(driverId, logs, { hosRuleSet: "70_8" }, asOf);

      expect(res.cycleLimitMinutes).toBe(70 * 60);
      expect(res.cycleOnDutyMinutesAccumulated).toBe(60 * 60);
      expect(res.cycleHoursRemaining).toBe(10);
      expect(res.violations).not.toContain("CYCLE_LIMIT_EXCEEDED");
    });

    it("should flag CYCLE_LIMIT_EXCEEDED when 60/7 or 70/8 hours are exceeded", () => {
      const base = new Date("2026-10-10T00:00:00Z");
      const logs: DutyLogEntry[] = [];

      // 7 days of 10.5 hours on-duty = 73.5 hours accumulated
      for (let day = 0; day < 7; day++) {
        logs.push({
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, day * 24 + 10),
          endTime: makeTime(base, day * 24 + 20.5),
        });
      }

      const asOf = makeTime(base, 7 * 24);
      const res = calculateDriverHosStatus(driverId, logs, { hosRuleSet: "70_8" }, asOf);

      expect(res.violations).toContain("CYCLE_LIMIT_EXCEEDED");
      expect(res.cycleMinutesRemaining).toBe(0);
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 5. 34-HOUR RESTART PROVISION                                                */
  /* -------------------------------------------------------------------------- */
  describe("34-Hour Restart (49 CFR 395.3(d))", () => {
    it("should reset the rolling cycle to 0 after 34 consecutive hours off duty", () => {
      const base = new Date("2026-10-10T00:00:00Z");
      const logs: DutyLogEntry[] = [
        // 50 hours of prior on-duty work
        {
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, 0),
          endTime: makeTime(base, 50),
        },
        // 35 hours consecutive OFF_DUTY / SLEEPER_BERTH restart
        {
          driverId,
          status: "OFF_DUTY",
          startTime: makeTime(base, 50),
          endTime: makeTime(base, 85), // 35 hours
        },
        // New post-restart shift
        {
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, 85),
          endTime: makeTime(base, 90), // 5 hours
        },
      ];

      const asOf = makeTime(base, 90);
      const res = calculateDriverHosStatus(driverId, logs, { hosRuleSet: "70_8" }, asOf);

      // Cycle on-duty time should only count post-restart activity (5 hours)
      expect(res.cycleOnDutyMinutesAccumulated).toBe(5 * 60);
      expect(res.cycleHoursRemaining).toBe(65);
      expect(res.exceptionsApplied.thirtyFourHourRestart).toBe(true);
      expect(res.last34HourRestartAt).toBeTruthy();
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 6. SLEEPER BERTH SPLIT PROVISION                                           */
  /* -------------------------------------------------------------------------- */
  describe("Sleeper Berth Split Exception (49 CFR 395.1(g)(1))", () => {
    it("should identify a qualifying 8/2 or 7/3 split and exclude rest from the 14-hour window", () => {
      const base = new Date("2026-10-18T00:00:00Z");
      const logs: DutyLogEntry[] = [
        {
          driverId,
          status: "OFF_DUTY",
          startTime: base,
          endTime: makeTime(base, 10),
        },
        {
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, 10),
          endTime: makeTime(base, 14), // 4h driving
        },
        {
          driverId,
          status: "SLEEPER_BERTH", // Qualifying 8-hour sleeper period
          startTime: makeTime(base, 14),
          endTime: makeTime(base, 22), // 8 hours
        },
        {
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, 22),
          endTime: makeTime(base, 26), // 4h driving
        },
        {
          driverId,
          status: "OFF_DUTY", // Qualifying 2-hour paired break
          startTime: makeTime(base, 26),
          endTime: makeTime(base, 28), // 2 hours
        },
      ];

      const asOf = makeTime(base, 28);
      const res = calculateDriverHosStatus(driverId, logs, { hasSleeperBerth: true }, asOf);

      expect(res.splitSleeperPairingFound).toBe(true);
      expect(res.exceptionsApplied.sleeperBerthSplit).toBe(true);
      expect(res.violations).not.toContain("DUTY_WINDOW_EXCEEDED");
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 7. EXCEPTIONS: SHORT-HAUL & ADVERSE CONDITIONS                             */
  /* -------------------------------------------------------------------------- */
  describe("Regulatory Exceptions", () => {
    it("should waive 30-minute break for 150-air-mile short-haul exemption", () => {
      const base = new Date("2026-10-18T00:00:00Z");
      const logs: DutyLogEntry[] = [
        {
          driverId,
          status: "OFF_DUTY",
          startTime: base,
          endTime: makeTime(base, 10),
        },
        {
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, 10),
          endTime: makeTime(base, 19), // 9h driving without 30m break
        },
      ];

      const asOf = makeTime(base, 19);
      const res = calculateDriverHosStatus(driverId, logs, { isShortHaul: true }, asOf);

      // Short-haul waives the 30-min break rule under 49 CFR 395.1(e)(1)
      expect(res.violations).not.toContain("BREAK_REQUIRED_NOW");
      expect(res.exceptionsApplied.shortHaul).toBe(true);
    });

    it("should grant +2 hours driving and window under Adverse Driving Conditions", () => {
      const base = new Date("2026-10-18T00:00:00Z");
      const logs: DutyLogEntry[] = [
        {
          driverId,
          status: "OFF_DUTY",
          startTime: base,
          endTime: makeTime(base, 10),
        },
        {
          driverId,
          status: "DRIVING",
          startTime: makeTime(base, 10),
          endTime: makeTime(base, 22), // 12 hours driving (legal under 13h adverse condition limit)
        },
      ];

      const asOf = makeTime(base, 22);
      const res = calculateDriverHosStatus(driverId, logs, { adverseConditionsActive: true }, asOf);

      // Under adverse conditions, limit is 13 hours
      expect(res.violations).not.toContain("DRIVING_LIMIT_EXCEEDED");
      expect(res.drivingMinutesRemaining).toBe(60); // 13h - 12h = 1h
      expect(res.exceptionsApplied.adverseConditions).toBe(true);
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 8. MISSING & STALE DATA HANDLING                                           */
  /* -------------------------------------------------------------------------- */
  describe("Missing and Stale Data Protections", () => {
    it("should return MISSING_DATA warning and unverified status when logs are empty", () => {
      const res = calculateDriverHosStatus(driverId, [], {}, new Date());

      expect(res.warnings).toContain("MISSING_DATA");
      expect(res.dataFreshnessStatus).toBe("MISSING");
      expect(res.isEldCertified).toBe(false);
    });

    it("should return STALE_DATA warning when last activity is > 24 hours old", () => {
      const pastTime = new Date(Date.now() - 36 * 60 * 60 * 1000); // 36 hours ago
      const logs: DutyLogEntry[] = [
        {
          driverId,
          status: "OFF_DUTY",
          startTime: new Date(pastTime.getTime() - 10 * 3600 * 1000),
          endTime: pastTime,
        },
      ];

      const res = calculateDriverHosStatus(driverId, logs, {}, new Date());

      expect(res.warnings).toContain("STALE_DATA");
      expect(res.dataFreshnessStatus).toBe("STALE");
    });

    it("should flag SIMULATED_LOGS_ACTIVE when logs are simulated and never claim ELD certification", () => {
      const logs: DutyLogEntry[] = [
        {
          driverId,
          status: "DRIVING",
          startTime: new Date(Date.now() - 2 * 3600 * 1000),
          endTime: new Date(),
          isSimulated: true,
          dataSource: "SIMULATED",
        },
      ];

      const res = calculateDriverHosStatus(driverId, logs, {}, new Date());

      expect(res.warnings).toContain("SIMULATED_LOGS_ACTIVE");
      expect(res.isEldCertified).toBe(false);
      expect(res.dataSource).toBe("SIMULATED");
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 9. SEQUENCE CONTINUITY VALIDATION                                          */
  /* -------------------------------------------------------------------------- */
  describe("Sequence Validation", () => {
    it("should detect overlapping duty log entries", () => {
      const base = new Date("2026-10-18T10:00:00Z");
      const overlappingLogs: DutyLogEntry[] = [
        {
          driverId,
          status: "DRIVING",
          startTime: base,
          endTime: makeTime(base, 4), // 10:00 to 14:00
        },
        {
          driverId,
          status: "ON_DUTY_NOT_DRIVING",
          startTime: makeTime(base, 3), // 13:00 to 15:00 (overlaps by 1h)
          endTime: makeTime(base, 5),
        },
      ];

      const validation = validateDutyStatusSequence(overlappingLogs);
      expect(validation.isValid).toBe(false);
      expect(validation.errors.length).toBeGreaterThan(0);
      expect(validation.errors[0]).toMatch(/Overlapping/i);
    });
  });
});
