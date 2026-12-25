import { describe, it, expect } from "vitest";
import {
  calculateTripFeasibility,
  getTimeZoneForState,
  parseAppointmentTime,
  TripLoadInput,
  TripDriverHosInput,
} from "../lib/scheduling/feasibility";

describe("Phase 5.3 — Deterministic Trip Feasibility & Scheduling Engine", () => {
  const baseLoad: TripLoadInput = {
    refNumber: "CHR-FEAS-01",
    originCity: "Chicago",
    originState: "IL",
    destinationCity: "Detroit",
    destinationState: "MI",
    pickupDate: "2026-10-20",
    pickupTimeWindow: "08:00 - 10:00",
    deliveryDate: "2026-10-20",
    deliveryTimeWindow: "18:00", // 18:00 delivery deadline
    loadedMiles: 280, // ~5.4 hours driving at 52 mph
  };

  /* -------------------------------------------------------------------------- */
  /* 1. FEASIBLE & TIGHT RUNS                                                   */
  /* -------------------------------------------------------------------------- */
  describe("Schedule Feasibility & Slack Evaluation", () => {
    it("should classify comfortable run as FEASIBLE with low lateness risk", () => {
      // 280 miles @ 52 mph = 5.4h driving + 4h facility dwell = 9.4h total
      // Pickup 08:00 -> Arrival ~15:24, deadline 18:00 (slack = ~2.6h)
      const res = calculateTripFeasibility(
        {
          ...baseLoad,
          deliveryDate: "2026-10-21",
          deliveryTimeWindow: "12:00", // deadline next day gives plenty of buffer
        },
        null,
        {
          departureTime: new Date("2026-10-20T08:00:00Z"),
        }
      );

      expect(res.feasibilityStatus).toBe("FEASIBLE");
      expect(res.latenessRisk).toBe("LOW");
      expect(res.scheduleSlackHours).toBeGreaterThan(3.0);
      expect(res.drivingHoursEstimated).toBeCloseTo(5.4, 1);
    });

    it("should classify run with < 3 hours buffer as TIGHT_SCHEDULE", () => {
      // 280 miles @ 52 mph = 5.4h driving + 2h load = 7.4h to arrival
      // Departure at 08:00 -> Arrival 15:24. Delivery appointment 17:00 (slack = 1.6h)
      const res = calculateTripFeasibility(
        {
          ...baseLoad,
          deliveryTimeWindow: "17:00",
        },
        null,
        {
          departureTime: new Date("2026-10-20T08:00:00Z"),
        }
      );

      expect(res.feasibilityStatus).toBe("TIGHT_SCHEDULE");
      expect(res.latenessRisk).toBe("MEDIUM");
      expect(res.scheduleSlackHours).toBeLessThan(3.0);
      expect(res.scheduleSlackHours).toBeGreaterThan(0);
    });

    it("should classify run as AT_RISK_LATE when arrival is projected after delivery deadline", () => {
      // 280 miles @ 52 mph = 5.4h driving + 2h load = 7.4h to arrival
      // Departure at 08:00 -> Arrival 15:24. Delivery appointment 12:00 (negative slack)
      const res = calculateTripFeasibility(
        {
          ...baseLoad,
          deliveryTimeWindow: "12:00",
        },
        null,
        {
          departureTime: new Date("2026-10-20T08:00:00Z"),
        }
      );

      expect(res.feasibilityStatus).toBe("AT_RISK_LATE");
      expect(res.latenessRisk).toBe("HIGH");
      expect(res.scheduleSlackMinutes).toBeLessThan(0);
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 2. MANDATORY BREAKS & REST CYCLES IN SCHEDULE                              */
  /* -------------------------------------------------------------------------- */
  describe("Mandatory HOS Break & Rest Cycle Insertion", () => {
    it("should insert mandatory 30-minute rest break when driving exceeds 8 hours", () => {
      // 520 miles @ 52 mph = 10 hours driving (exceeds 8h break interval)
      const res = calculateTripFeasibility(
        {
          ...baseLoad,
          loadedMiles: 520,
        },
        null,
        {
          departureTime: new Date("2026-10-20T08:00:00Z"),
        }
      );

      expect(res.requiresBreakCount).toBe(1);
      expect(res.mandatoryRestHoursEstimated).toBe(0.5);

      const breakMilestone = res.milestones.find((m) => m.type === "REST_BREAK_30M");
      expect(breakMilestone).toBeDefined();
      expect(breakMilestone?.description).toMatch(/30-minute/i);
    });

    it("should insert mandatory 10-hour off-duty rest when driving exceeds 11 hours", () => {
      // 800 miles @ 52 mph = 15.4 hours driving (exceeds single 11h driving shift)
      const res = calculateTripFeasibility(
        {
          ...baseLoad,
          loadedMiles: 800,
        },
        null,
        {
          departureTime: new Date("2026-10-20T08:00:00Z"),
        }
      );

      expect(res.requiresTenHourRestCount).toBe(1);
      expect(res.mandatoryRestHoursEstimated).toBeGreaterThanOrEqual(10.0);

      const restMilestone = res.milestones.find((m) => m.type === "TEN_HOUR_REST");
      expect(restMilestone).toBeDefined();
      expect(restMilestone?.description).toMatch(/10-hour/i);
    });

    it("should waive 30-minute break when driver has short-haul exemption", () => {
      const res = calculateTripFeasibility(
        {
          ...baseLoad,
          loadedMiles: 520,
        },
        {
          drivingHoursRemaining: 11,
          dutyWindowHoursRemaining: 14,
          cycleHoursRemaining: 70,
          hoursUntilBreakRequired: 8,
          isShortHaul: true,
        },
        {
          departureTime: new Date("2026-10-20T08:00:00Z"),
        }
      );

      expect(res.requiresBreakCount).toBe(0);
      expect(res.milestones.some((m) => m.type === "REST_BREAK_30M")).toBe(false);
    });

    it("should flag INFEASIBLE_HOURS_VIOLATION when driving hours exceed driver cycle hours", () => {
      // 800 miles = 15.4h driving. Driver has only 10 cycle hours left.
      const res = calculateTripFeasibility(
        {
          ...baseLoad,
          loadedMiles: 800,
        },
        {
          drivingHoursRemaining: 11,
          dutyWindowHoursRemaining: 14,
          cycleHoursRemaining: 10, // only 10h cycle remaining
          hoursUntilBreakRequired: 8,
        },
        {
          departureTime: new Date("2026-10-20T08:00:00Z"),
        }
      );

      expect(res.exceedsDriverCycle).toBe(true);
      expect(res.feasibilityStatus).toBe("INFEASIBLE_HOURS_VIOLATION");
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 3. TIME-ZONE RESOLUTION & PARSING                                          */
  /* -------------------------------------------------------------------------- */
  describe("Time-Zone Transitions & Parsing", () => {
    it("should accurately identify US state time zones and compute timezone shift", () => {
      expect(getTimeZoneForState("IL")).toBe("America/Chicago");
      expect(getTimeZoneForState("NY")).toBe("America/New_York");
      expect(getTimeZoneForState("CA")).toBe("America/Los_Angeles");
      expect(getTimeZoneForState("CO")).toBe("America/Denver");

      // Chicago, IL (CT) to New York, NY (ET) = +1 hour shift
      const res = calculateTripFeasibility({
        ...baseLoad,
        originState: "IL",
        destinationState: "NY",
      });

      expect(res.originTimezone).toBe("America/Chicago");
      expect(res.destinationTimezone).toBe("America/New_York");
      expect(res.timezoneShiftHours).toBe(1);
    });

    it("should parse appointment windows with time ranges", () => {
      const parsedStart = parseAppointmentTime("2026-10-25", "08:00 - 12:00", false);
      expect(parsedStart?.toISOString()).toContain("2026-10-25T08:00:00");

      const parsedDeadline = parseAppointmentTime("2026-10-25", "08:00 - 12:00", true);
      expect(parsedDeadline?.toISOString()).toContain("2026-10-25T12:00:00");
    });
  });

  /* -------------------------------------------------------------------------- */
  /* 4. EDGE CASES & SAFE PROTECTIONS                                           */
  /* -------------------------------------------------------------------------- */
  describe("Edge Case Protections", () => {
    it("should handle zero-mile trip safely without division by zero", () => {
      const res = calculateTripFeasibility({
        ...baseLoad,
        loadedMiles: 0,
      });

      expect(res.drivingHoursEstimated).toBe(0);
      expect(res.feasibilityStatus).toBe("MISSING_APPOINTMENT");
      expect(res.warnings.some((w) => w.includes("missing or zero"))).toBe(true);
    });

    it("should handle missing delivery appointment date gracefully", () => {
      const res = calculateTripFeasibility({
        ...baseLoad,
        deliveryDate: "",
      });

      expect(res.feasibilityStatus).toBe("MISSING_APPOINTMENT");
      expect(res.latenessRisk).toBe("UNKNOWN");
      expect(res.warnings.some((w) => w.includes("Delivery date or appointment time missing"))).toBe(true);
    });
  });
});
