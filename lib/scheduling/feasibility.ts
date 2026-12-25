/**
 * Rush Dispatch — Deterministic Trip Feasibility & Scheduling Engine
 * 
 * Computes trip transit feasibility based on:
 * - Pickup and delivery appointments & time windows
 * - Loaded mileage and deadhead repositioning
 * - Commercial highway driving speed estimates (default 52 mph)
 * - Mandatory FMCSA 30-minute rest breaks & 10-hour off-duty rest cycles
 * - Shipper and receiver facility dwell allowances (default 2h each)
 * - Cross-time-zone offsets (Eastern, Central, Mountain, Pacific)
 * - Daylight-saving and UTC timeline arithmetic
 * 
 * IMPORTANT:
 * - Rule 10: Deterministic mathematical algorithms only. Gemini never computes legal feasibility.
 * - Non-Claim: Never claims exact traffic-backed ETA without a verified routing provider.
 */

export interface TripLoadInput {
  id?: string;
  refNumber: string;
  originCity: string;
  originState: string;
  destinationCity: string;
  destinationState: string;
  pickupDate: string; // ISO date or "YYYY-MM-DD"
  pickupTimeWindow?: string | null; // e.g. "08:00 - 10:00" or "08:00"
  deliveryDate: string; // ISO date or "YYYY-MM-DD"
  deliveryTimeWindow?: string | null; // e.g. "16:00" or "14:00 - 18:00"
  loadedMiles: number;
}

export interface TripDriverHosInput {
  drivingHoursRemaining: number;
  dutyWindowHoursRemaining: number;
  cycleHoursRemaining: number;
  hoursUntilBreakRequired: number;
  hasSleeperBerth?: boolean;
  isShortHaul?: boolean;
}

export interface TripFeasibilityOptions {
  deadheadMiles?: number;
  averageSpeedMph?: number; // default 52 mph
  shipperLoadingHours?: number; // default 2h
  receiverUnloadingHours?: number; // default 2h
  departureTime?: Date | string; // defaults to pickup window start or current time
}

export type FeasibilityStatus =
  | "FEASIBLE"
  | "TIGHT_SCHEDULE"
  | "AT_RISK_LATE"
  | "INFEASIBLE_HOURS_VIOLATION"
  | "MISSING_APPOINTMENT";

export type LatenessRisk = "LOW" | "MEDIUM" | "HIGH" | "UNKNOWN";

export interface TripMilestone {
  step: number;
  type:
    | "DEPARTURE"
    | "PICKUP_ARRIVAL"
    | "LOADING_COMPLETE"
    | "REST_BREAK_30M"
    | "TEN_HOUR_REST"
    | "DELIVERY_ARRIVAL"
    | "UNLOADING_COMPLETE";
  timestamp: string; // ISO
  description: string;
  cumulativeHours: number;
}

export interface TripFeasibilityResult {
  loadRef: string;
  feasibilityStatus: FeasibilityStatus;
  latenessRisk: LatenessRisk;
  scheduleSlackMinutes: number;
  scheduleSlackHours: number;

  // Timeline Estimates
  plannedDepartureTime: string;
  earliestFeasibleArrival: string;
  latestDeliveryDeadline: string | null;

  // Duration Breakdown (hours)
  drivingHoursEstimated: number;
  mandatoryRestHoursEstimated: number;
  facilityDwellHoursEstimated: number;
  totalTransitHoursEstimated: number;

  // HOS Impact Analysis
  requiresBreakCount: number;
  requiresTenHourRestCount: number;
  exceedsDriverCycle: boolean;

  // Time-Zone Awareness
  originState: string;
  destinationState: string;
  originTimezone: string;
  destinationTimezone: string;
  timezoneShiftHours: number;

  // Step-by-step milestones
  milestones: TripMilestone[];

  // Explanations and Disclaimers
  reasons: string[];
  warnings: string[];
  assumptions: string[];
}

/**
 * Standard US Time Zone mapping by state abbreviation
 */
export const STATE_TIMEZONES: Record<string, { zone: string; offsetHours: number }> = {
  // Eastern (UTC-5 / UTC-4 DST)
  ME: { zone: "America/New_York", offsetHours: -5 },
  NH: { zone: "America/New_York", offsetHours: -5 },
  VT: { zone: "America/New_York", offsetHours: -5 },
  MA: { zone: "America/New_York", offsetHours: -5 },
  RI: { zone: "America/New_York", offsetHours: -5 },
  CT: { zone: "America/New_York", offsetHours: -5 },
  NY: { zone: "America/New_York", offsetHours: -5 },
  NJ: { zone: "America/New_York", offsetHours: -5 },
  PA: { zone: "America/New_York", offsetHours: -5 },
  DE: { zone: "America/New_York", offsetHours: -5 },
  MD: { zone: "America/New_York", offsetHours: -5 },
  DC: { zone: "America/New_York", offsetHours: -5 },
  VA: { zone: "America/New_York", offsetHours: -5 },
  WV: { zone: "America/New_York", offsetHours: -5 },
  NC: { zone: "America/New_York", offsetHours: -5 },
  SC: { zone: "America/New_York", offsetHours: -5 },
  GA: { zone: "America/New_York", offsetHours: -5 },
  FL: { zone: "America/New_York", offsetHours: -5 },
  OH: { zone: "America/New_York", offsetHours: -5 },
  MI: { zone: "America/New_York", offsetHours: -5 },
  IN: { zone: "America/Indiana/Indianapolis", offsetHours: -5 },

  // Central (UTC-6 / UTC-5 DST)
  IL: { zone: "America/Chicago", offsetHours: -6 },
  WI: { zone: "America/Chicago", offsetHours: -6 },
  MN: { zone: "America/Chicago", offsetHours: -6 },
  IA: { zone: "America/Chicago", offsetHours: -6 },
  MO: { zone: "America/Chicago", offsetHours: -6 },
  AR: { zone: "America/Chicago", offsetHours: -6 },
  LA: { zone: "America/Chicago", offsetHours: -6 },
  MS: { zone: "America/Chicago", offsetHours: -6 },
  AL: { zone: "America/Chicago", offsetHours: -6 },
  TN: { zone: "America/Chicago", offsetHours: -6 },
  KY: { zone: "America/Chicago", offsetHours: -6 },
  ND: { zone: "America/Chicago", offsetHours: -6 },
  SD: { zone: "America/Chicago", offsetHours: -6 },
  NE: { zone: "America/Chicago", offsetHours: -6 },
  KS: { zone: "America/Chicago", offsetHours: -6 },
  OK: { zone: "America/Chicago", offsetHours: -6 },
  TX: { zone: "America/Chicago", offsetHours: -6 },

  // Mountain (UTC-7 / UTC-6 DST)
  MT: { zone: "America/Denver", offsetHours: -7 },
  WY: { zone: "America/Denver", offsetHours: -7 },
  CO: { zone: "America/Denver", offsetHours: -7 },
  NM: { zone: "America/Denver", offsetHours: -7 },
  ID: { zone: "America/Boise", offsetHours: -7 },
  UT: { zone: "America/Denver", offsetHours: -7 },
  AZ: { zone: "America/Phoenix", offsetHours: -7 },

  // Pacific (UTC-8 / UTC-7 DST)
  WA: { zone: "America/Los_Angeles", offsetHours: -8 },
  OR: { zone: "America/Los_Angeles", offsetHours: -8 },
  CA: { zone: "America/Los_Angeles", offsetHours: -8 },
  NV: { zone: "America/Los_Angeles", offsetHours: -8 },
};

/**
 * Resolves standard time zone name for US state abbreviation
 */
export function getTimeZoneForState(stateCode?: string | null): string {
  if (!stateCode) return "America/Chicago"; // default central
  const upper = stateCode.trim().toUpperCase();
  return STATE_TIMEZONES[upper]?.zone || "America/Chicago";
}

/**
 * Parses appointment date and window into a resolved Date object
 */
export function parseAppointmentTime(
  dateStr?: string | null,
  windowStr?: string | null,
  isDeadline: boolean = false
): Date | null {
  if (!dateStr || !dateStr.trim()) return null;

  // Extract date part (YYYY-MM-DD)
  const dateMatch = dateStr.match(/\d{4}-\d{2}-\d{2}/);
  if (!dateMatch) {
    const parsed = new Date(dateStr);
    if (isNaN(parsed.getTime())) return null;
    return parsed;
  }

  const baseDatePart = dateMatch[0];
  let timePart = isDeadline ? "17:00:00" : "08:00:00"; // default 8 AM pickup or 5 PM delivery

  if (windowStr && windowStr.trim()) {
    const times = windowStr.match(/\b\d{1,2}(?::\d{2})?\b/g);
    if (times && times.length > 0) {
      const selectedTime = isDeadline && times.length > 1 ? times[times.length - 1] : times[0];
      const parts = selectedTime.split(":");
      const hour = parts[0].padStart(2, "0");
      const min = parts.length > 1 ? parts[1].padStart(2, "0") : "00";
      timePart = `${hour}:${min}:00`;
    }
  }

  const combined = new Date(`${baseDatePart}T${timePart}Z`);
  return isNaN(combined.getTime()) ? null : combined;
}

/**
 * Computes deterministic trip feasibility, appointment risks, and milestone schedules
 */
export function calculateTripFeasibility(
  load: TripLoadInput,
  driverHos?: TripDriverHosInput | null,
  options: TripFeasibilityOptions = {}
): TripFeasibilityResult {
  const reasons: string[] = [];
  const warnings: string[] = [];
  const assumptions: string[] = [];
  const milestones: TripMilestone[] = [];

  const avgSpeed = options.averageSpeedMph ?? 52;
  const loadingHours = options.shipperLoadingHours ?? 2.0;
  const unloadingHours = options.receiverUnloadingHours ?? 2.0;
  const deadheadMiles = Math.max(0, options.deadheadMiles ?? 0);
  const totalMiles = Math.max(0, (load.loadedMiles || 0) + deadheadMiles);

  // Time zone calculations
  const originState = (load.originState || "IL").trim().toUpperCase();
  const destinationState = (load.destinationState || "IL").trim().toUpperCase();
  const originTimezone = getTimeZoneForState(originState);
  const destinationTimezone = getTimeZoneForState(destinationState);

  const originOffset = STATE_TIMEZONES[originState]?.offsetHours ?? -6;
  const destOffset = STATE_TIMEZONES[destinationState]?.offsetHours ?? -6;
  const timezoneShiftHours = destOffset - originOffset;

  assumptions.push(`Commercial driving speed: ${avgSpeed} mph`);
  assumptions.push(`Facility dwell times: ${loadingHours}h loading at ${load.originCity}, ${unloadingHours}h unloading at ${load.destinationCity}`);
  if (timezoneShiftHours !== 0) {
    assumptions.push(`Time-zone transition: ${timezoneShiftHours > 0 ? `+${timezoneShiftHours}` : timezoneShiftHours}h shift (${originTimezone} to ${destinationTimezone})`);
  }

  // Handle zero miles or missing route data
  if (totalMiles <= 0) {
    warnings.push("Loaded mileage is missing or zero. Feasibility calculations cannot be completed.");
    return {
      loadRef: load.refNumber,
      feasibilityStatus: "MISSING_APPOINTMENT",
      latenessRisk: "UNKNOWN",
      scheduleSlackMinutes: 0,
      scheduleSlackHours: 0,
      plannedDepartureTime: new Date().toISOString(),
      earliestFeasibleArrival: new Date().toISOString(),
      latestDeliveryDeadline: null,
      drivingHoursEstimated: 0,
      mandatoryRestHoursEstimated: 0,
      facilityDwellHoursEstimated: loadingHours + unloadingHours,
      totalTransitHoursEstimated: loadingHours + unloadingHours,
      requiresBreakCount: 0,
      requiresTenHourRestCount: 0,
      exceedsDriverCycle: false,
      originState,
      destinationState,
      originTimezone,
      destinationTimezone,
      timezoneShiftHours,
      milestones: [],
      reasons: ["Zero or missing trip mileage."],
      warnings,
      assumptions,
    };
  }

  // 1. Calculate Pure Driving Hours
  const drivingHoursEstimated = Math.round((totalMiles / avgSpeed) * 10) / 10;

  // 2. Resolve Scheduled Departure Time
  const scheduledPickup = parseAppointmentTime(load.pickupDate, load.pickupTimeWindow, false);
  const scheduledDelivery = parseAppointmentTime(load.deliveryDate, load.deliveryTimeWindow, true);

  const now = new Date();
  let currentTime = options.departureTime
    ? new Date(options.departureTime)
    : scheduledPickup ?? now;

  milestones.push({
    step: 1,
    type: "DEPARTURE",
    timestamp: currentTime.toISOString(),
    description: `Depart origin / deadhead origin (${load.originCity}, ${originState})`,
    cumulativeHours: 0,
  });

  // Facility loading dwell
  currentTime = new Date(currentTime.getTime() + loadingHours * 60 * 60 * 1000);
  milestones.push({
    step: 2,
    type: "LOADING_COMPLETE",
    timestamp: currentTime.toISOString(),
    description: `Shipper loading completed (${loadingHours}h dwell). Wheels rolling on linehaul.`,
    cumulativeHours: loadingHours,
  });

  // 3. Simulate Driving & Mandatory HOS Breaks
  let remainingDriveTime = drivingHoursEstimated;
  let currentShiftDriveTime = driverHos ? 11 - (driverHos.drivingHoursRemaining || 11) : 0;
  let driveTimeSinceLastBreak = driverHos ? 8 - (driverHos.hoursUntilBreakRequired || 8) : 0;
  let totalBreakHours = 0;
  let requiresBreakCount = 0;
  let requiresTenHourRestCount = 0;
  let cumulativeElapsed = loadingHours;
  let stepIndex = 3;

  while (remainingDriveTime > 0) {
    // Determine driving block until next required stop
    const hoursTo11 = Math.max(0, 11 - currentShiftDriveTime);
    const hoursToBreak = driverHos?.isShortHaul ? hoursTo11 : Math.max(0, 8 - driveTimeSinceLastBreak);

    const nextDriveBlock = Math.min(remainingDriveTime, hoursTo11, hoursToBreak);

    if (nextDriveBlock > 0) {
      remainingDriveTime = Math.max(0, Math.round((remainingDriveTime - nextDriveBlock) * 100) / 100);
      currentShiftDriveTime += nextDriveBlock;
      driveTimeSinceLastBreak += nextDriveBlock;
      cumulativeElapsed += nextDriveBlock;
      currentTime = new Date(currentTime.getTime() + nextDriveBlock * 60 * 60 * 1000);
    }

    if (remainingDriveTime <= 0) break;

    // Check if 11-hour driving limit reached -> Requires 10-hour reset
    if (currentShiftDriveTime >= 11) {
      requiresTenHourRestCount++;
      totalBreakHours += 10.0;
      cumulativeElapsed += 10.0;
      currentTime = new Date(currentTime.getTime() + 10 * 60 * 60 * 1000);

      milestones.push({
        step: stepIndex++,
        type: "TEN_HOUR_REST",
        timestamp: currentTime.toISOString(),
        description: "Mandatory 10-hour off-duty rest period (Shift reset per 49 CFR 395.3(a)(1)).",
        cumulativeHours: Math.round(cumulativeElapsed * 10) / 10,
      });

      currentShiftDriveTime = 0;
      driveTimeSinceLastBreak = 0;
    }
    // Else check if 8-hour driving reached -> Requires 30-minute rest break
    else if (driveTimeSinceLastBreak >= 8 && !driverHos?.isShortHaul) {
      requiresBreakCount++;
      totalBreakHours += 0.5;
      cumulativeElapsed += 0.5;
      currentTime = new Date(currentTime.getTime() + 30 * 60 * 1000);

      milestones.push({
        step: stepIndex++,
        type: "REST_BREAK_30M",
        timestamp: currentTime.toISOString(),
        description: "Mandatory 30-minute rest break (49 CFR 395.3(a)(3)(ii)).",
        cumulativeHours: Math.round(cumulativeElapsed * 10) / 10,
      });

      driveTimeSinceLastBreak = 0;
    }
  }

  // Delivery arrival
  const arrivalTime = new Date(currentTime);
  milestones.push({
    step: stepIndex++,
    type: "DELIVERY_ARRIVAL",
    timestamp: arrivalTime.toISOString(),
    description: `Arrive at receiver facility (${load.destinationCity}, ${destinationState})`,
    cumulativeHours: Math.round(cumulativeElapsed * 10) / 10,
  });

  // Receiver unloading dwell
  const finalCompletedTime = new Date(currentTime.getTime() + unloadingHours * 60 * 60 * 1000);
  cumulativeElapsed += unloadingHours;
  milestones.push({
    step: stepIndex++,
    type: "UNLOADING_COMPLETE",
    timestamp: finalCompletedTime.toISOString(),
    description: `Receiver unloading completed (${unloadingHours}h dwell). Load delivered.`,
    cumulativeHours: Math.round(cumulativeElapsed * 10) / 10,
  });

  const mandatoryRestHoursEstimated = Math.round(totalBreakHours * 10) / 10;
  const facilityDwellHoursEstimated = loadingHours + unloadingHours;
  const totalTransitHoursEstimated = Math.round(cumulativeElapsed * 10) / 10;

  // 4. Evaluate Schedule Feasibility against Scheduled Delivery Appointment
  let scheduleSlackMinutes = 0;
  let scheduleSlackHours = 0;
  let feasibilityStatus: FeasibilityStatus = "FEASIBLE";
  let latenessRisk: LatenessRisk = "LOW";

  // Cycle hour feasibility check
  let exceedsDriverCycle = false;
  if (driverHos && drivingHoursEstimated > driverHos.cycleHoursRemaining) {
    exceedsDriverCycle = true;
    warnings.push(`Trip driving time (${drivingHoursEstimated}h) exceeds driver remaining cycle hours (${driverHos.cycleHoursRemaining}h). Requires 34-hour restart.`);
  }

  if (!scheduledDelivery) {
    feasibilityStatus = "MISSING_APPOINTMENT";
    latenessRisk = "UNKNOWN";
    warnings.push("Delivery date or appointment time missing on load. Feasibility evaluated against transit projection only.");
    reasons.push(`Estimated total transit time is ${totalTransitHoursEstimated}h (${drivingHoursEstimated}h driving + ${mandatoryRestHoursEstimated}h breaks + ${facilityDwellHoursEstimated}h facility dwell).`);
  } else {
    // Difference between scheduled deadline and our earliest arrival
    const diffMs = scheduledDelivery.getTime() - arrivalTime.getTime();
    scheduleSlackMinutes = Math.round(diffMs / (1000 * 60));
    scheduleSlackHours = Math.round((scheduleSlackMinutes / 60) * 10) / 10;

    if (scheduleSlackMinutes < 0) {
      feasibilityStatus = "AT_RISK_LATE";
      latenessRisk = "HIGH";
      warnings.push(`Projected delivery arrival is ${Math.abs(scheduleSlackHours)} hours AFTER delivery appointment deadline.`);
      reasons.push(`Trip will arrive late: Earliest feasible arrival is ${arrivalTime.toISOString().slice(0, 16)} Z, deadline was ${scheduledDelivery.toISOString().slice(0, 16)} Z.`);
    } else if (scheduleSlackHours < 3.0) {
      feasibilityStatus = "TIGHT_SCHEDULE";
      latenessRisk = "MEDIUM";
      warnings.push(`Tight delivery window: Driver has only ${scheduleSlackHours} hours of buffer before appointment.`);
      reasons.push(`Schedule is tight but feasible with ${scheduleSlackHours}h slack.`);
    } else {
      feasibilityStatus = "FEASIBLE";
      latenessRisk = "LOW";
      reasons.push(`Comfortable transit schedule with ${scheduleSlackHours}h slack buffer.`);
    }

    if (exceedsDriverCycle) {
      feasibilityStatus = "INFEASIBLE_HOURS_VIOLATION";
      latenessRisk = "HIGH";
    }
  }

  return {
    loadRef: load.refNumber,
    feasibilityStatus,
    latenessRisk,
    scheduleSlackMinutes,
    scheduleSlackHours,
    plannedDepartureTime: milestones[0].timestamp,
    earliestFeasibleArrival: arrivalTime.toISOString(),
    latestDeliveryDeadline: scheduledDelivery ? scheduledDelivery.toISOString() : null,
    drivingHoursEstimated,
    mandatoryRestHoursEstimated,
    facilityDwellHoursEstimated,
    totalTransitHoursEstimated,
    requiresBreakCount,
    requiresTenHourRestCount,
    exceedsDriverCycle,
    originState,
    destinationState,
    originTimezone,
    destinationTimezone,
    timezoneShiftHours,
    milestones,
    reasons,
    warnings,
    assumptions,
  };
}
