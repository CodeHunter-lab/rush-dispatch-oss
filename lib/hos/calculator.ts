/**
 * Rush Dispatch — Deterministic Hours of Service (HOS) Engine
 * 
 * Implements FMCSA 49 CFR Part 395 property-carrying commercial vehicle regulations:
 * - 11-Hour Driving Limit (49 CFR 395.3(a)(3)(i))
 * - 14-Hour Driving Window (49 CFR 395.3(a)(2))
 * - 30-Minute Rest Break Requirement (49 CFR 395.3(a)(3)(ii) - post-2020 revision)
 * - 60-Hour / 7-Day & 70-Hour / 8-Day Cycle Limits (49 CFR 395.3(b))
 * - 34-Hour Restart Provision (49 CFR 395.3(d))
 * - Sleeper Berth Split Exception (49 CFR 395.1(g)(1) - 8/2 and 7/3 splits)
 * - 150-Air-Mile Short-Haul Exception (49 CFR 395.1(e)(1))
 * - Adverse Driving Conditions 2-Hour Extension (49 CFR 395.1(b)(1))
 * 
 * IMPORTANT:
 * - Rule 10: All calculations are deterministic TypeScript algorithms. Gemini is NEVER used to calculate legal compliance.
 * - Non-Certification: Simulated or manually entered logs are clearly labeled and never represented as certified ELD data.
 */

export type DutyStatus = "OFF_DUTY" | "SLEEPER_BERTH" | "DRIVING" | "ON_DUTY_NOT_DRIVING";

export type HosCycleRule = "70_8" | "60_7";

export interface DutyLogEntry {
  id?: string;
  driverId: string;
  status: DutyStatus;
  startTime: Date | string;
  endTime?: Date | string | null; // null represents currently active status
  durationMinutes?: number | null;
  locationCity?: string | null;
  locationState?: string | null;
  dataSource?: "MANUAL" | "SIMULATED" | "ELD_MOCK";
  isManualEntry?: boolean;
  isSimulated?: boolean;
  remarks?: string | null;
}

export interface DriverHosConfig {
  hosRuleSet?: HosCycleRule; // "70_8" (default) or "60_7"
  isShortHaul?: boolean; // 150-air-mile radius exception
  hasSleeperBerth?: boolean; // Equipped with compliant sleeper berth
  adverseConditionsActive?: boolean; // Active 2-hour exception
  timezone?: string; // e.g. "America/Chicago"
}

export type HosViolationType =
  | "DRIVING_LIMIT_EXCEEDED"
  | "DUTY_WINDOW_EXCEEDED"
  | "BREAK_REQUIRED_NOW"
  | "CYCLE_LIMIT_EXCEEDED";

export type HosWarningType =
  | "DRIVING_LIMIT_APPROACHING"
  | "DUTY_WINDOW_APPROACHING"
  | "BREAK_APPROACHING"
  | "CYCLE_LIMIT_APPROACHING"
  | "STALE_DATA"
  | "MISSING_DATA"
  | "SIMULATED_LOGS_ACTIVE";

export interface HosStatusResult {
  driverId: string;
  asOfTime: string; // ISO string of calculation timestamp
  currentStatus: DutyStatus;
  isStatusActive: boolean;

  // Remaining allowances (in minutes and decimal hours)
  drivingMinutesRemaining: number;
  drivingHoursRemaining: number;

  dutyWindowMinutesRemaining: number;
  dutyWindowHoursRemaining: number;

  cycleMinutesRemaining: number;
  cycleHoursRemaining: number;
  cycleLimitMinutes: number;
  cycleOnDutyMinutesAccumulated: number;

  minutesUntilBreakRequired: number; // minutes until 8h driving limit reached
  hoursUntilBreakRequired: number;

  // Shift & Cycle metrics
  shiftDrivingMinutes: number;
  shiftOnDutyMinutes: number;
  last10HourRestAt?: string | null;
  last34HourRestartAt?: string | null;

  // Split-sleeper status
  splitSleeperEligible: boolean;
  splitSleeperPairingFound: boolean;
  splitPeriods: Array<{
    status: DutyStatus;
    startTime: string;
    endTime: string;
    durationMinutes: number;
  }>;

  // Exceptions in effect
  exceptionsApplied: {
    shortHaul: boolean;
    adverseConditions: boolean;
    sleeperBerthSplit: boolean;
    thirtyFourHourRestart: boolean;
  };

  // Compliance Flags
  isCompliant: boolean;
  violations: HosViolationType[];
  warnings: HosWarningType[];
  explanations: string[];

  // Data Integrity & Provenance
  dataSource: "MANUAL" | "SIMULATED" | "ELD_MOCK" | "NONE";
  isEldCertified: boolean; // Always FALSE for simulated or manual logs
  dataFreshnessStatus: "FRESH" | "STALE" | "MISSING";
}

/**
 * Normalizes input date or string to Date object
 */
function toDate(d: Date | string): Date {
  return typeof d === "string" ? new Date(d) : d;
}

/**
 * Computes difference in minutes between two dates
 */
function diffMinutes(start: Date, end: Date): number {
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / (1000 * 60)));
}

/**
 * Deterministic Driver Hours of Service Calculator
 */
export function calculateDriverHosStatus(
  driverId: string,
  rawLogs: DutyLogEntry[],
  config: DriverHosConfig = {},
  asOf: Date = new Date()
): HosStatusResult {
  const asOfTime = asOf.toISOString();
  const ruleSet = config.hosRuleSet || "70_8";
  const isShortHaul = Boolean(config.isShortHaul);
  const adverseActive = Boolean(config.adverseConditionsActive);

  // Maximum legal limits (minutes)
  const maxDrivingMinutes = (11 + (adverseActive ? 2 : 0)) * 60; // 11h or 13h
  const maxWindowMinutes = (14 + (adverseActive ? 2 : 0)) * 60; // 14h or 16h
  const maxBreakIntervalMinutes = 8 * 60; // 8 hours driving before 30m break
  const cycleLimitMinutes = (ruleSet === "60_7" ? 60 : 70) * 60; // 60h or 70h
  const cycleDays = ruleSet === "60_7" ? 7 : 8;

  const violations: HosViolationType[] = [];
  const warnings: HosWarningType[] = [];
  const explanations: string[] = [];

  // Handle missing data case
  if (!rawLogs || rawLogs.length === 0) {
    warnings.push("MISSING_DATA");
    explanations.push("No duty logs on record for driver. Compliance cannot be verified.");
    return {
      driverId,
      asOfTime,
      currentStatus: "OFF_DUTY",
      isStatusActive: false,
      drivingMinutesRemaining: 0,
      drivingHoursRemaining: 0,
      dutyWindowMinutesRemaining: 0,
      dutyWindowHoursRemaining: 0,
      cycleMinutesRemaining: cycleLimitMinutes,
      cycleHoursRemaining: ruleSet === "60_7" ? 60 : 70,
      cycleLimitMinutes,
      cycleOnDutyMinutesAccumulated: 0,
      minutesUntilBreakRequired: 0,
      hoursUntilBreakRequired: 0,
      shiftDrivingMinutes: 0,
      shiftOnDutyMinutes: 0,
      splitSleeperEligible: false,
      splitSleeperPairingFound: false,
      splitPeriods: [],
      exceptionsApplied: {
        shortHaul: isShortHaul,
        adverseConditions: adverseActive,
        sleeperBerthSplit: false,
        thirtyFourHourRestart: false,
      },
      isCompliant: true,
      violations: [],
      warnings,
      explanations,
      dataSource: "NONE",
      isEldCertified: false,
      dataFreshnessStatus: "MISSING",
    };
  }

  // Sort logs chronologically ascending
  const sortedLogs = [...rawLogs]
    .map((l) => ({
      ...l,
      startDate: toDate(l.startTime),
      endDate: l.endTime ? toDate(l.endTime) : asOf,
    }))
    .filter((l) => l.startDate <= asOf)
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());

  // Determine current active duty status
  const lastLog = sortedLogs[sortedLogs.length - 1];
  const currentStatus = lastLog.status;
  const isStatusActive = !lastLog.endTime || toDate(lastLog.endTime) >= asOf;

  // Determine Data Source & Simulated Warnings
  const hasSimulated = sortedLogs.some((l) => l.isSimulated || l.dataSource === "SIMULATED");
  const dataSource = hasSimulated ? "SIMULATED" : (lastLog.dataSource || "MANUAL");
  if (hasSimulated) {
    warnings.push("SIMULATED_LOGS_ACTIVE");
    explanations.push("Simulated duty logs detected. Calculations are for dispatch planning only and are NOT certified ELD compliance.");
  }

  // Data freshness check: if last log ended more than 24h before asOf
  const lastActivityTime = lastLog.endDate;
  const minutesSinceLastActivity = diffMinutes(lastActivityTime, asOf);
  let dataFreshnessStatus: "FRESH" | "STALE" | "MISSING" = "FRESH";
  if (minutesSinceLastActivity > 24 * 60) {
    dataFreshnessStatus = "STALE";
    warnings.push("STALE_DATA");
    explanations.push(`Last recorded duty status ended ${Math.round(minutesSinceLastActivity / 60)} hours ago. Driver current status requires verification.`);
  }

  /* -------------------------------------------------------------------------- */
  /* 1. FIND LAST 34-HOUR RESTART & LAST QUALIFYING 10-HOUR OFF-DUTY PERIOD     */
  /* -------------------------------------------------------------------------- */
  let last34HourRestartAt: Date | null = null;
  let last10HourRestEnd: Date | null = null;

  // Search for consecutive off-duty / sleeper periods >= 34h and >= 10h
  for (let i = 0; i < sortedLogs.length; i++) {
    const entry = sortedLogs[i];
    if (entry.status === "OFF_DUTY" || entry.status === "SLEEPER_BERTH") {
      // Find contiguous off-duty segments
      let combinedEnd = entry.endDate;
      let j = i + 1;
      while (
        j < sortedLogs.length &&
        (sortedLogs[j].status === "OFF_DUTY" || sortedLogs[j].status === "SLEEPER_BERTH") &&
        sortedLogs[j].startDate.getTime() <= combinedEnd.getTime() + 1000 * 60 // contiguous within 1 min
      ) {
        combinedEnd = sortedLogs[j].endDate > combinedEnd ? sortedLogs[j].endDate : combinedEnd;
        j++;
      }
      const restDuration = diffMinutes(entry.startDate, combinedEnd);

      if (restDuration >= 34 * 60) {
        last34HourRestartAt = combinedEnd;
        last10HourRestEnd = combinedEnd;
      } else if (restDuration >= 10 * 60) {
        last10HourRestEnd = combinedEnd;
      }
    }
  }

  // If no 10-hour rest was found, the current shift began at the very first on-duty activity
  const shiftStartReference = last10HourRestEnd || sortedLogs[0].startDate;

  /* -------------------------------------------------------------------------- */
  /* 2. SLEEPER BERTH SPLIT PROVISION EVALUATION (49 CFR 395.1(g)(1))           */
  /* -------------------------------------------------------------------------- */
  let splitSleeperPairingFound = false;
  let splitSleeperExcludedMinutes = 0;
  const splitPeriods: Array<{
    status: DutyStatus;
    startTime: string;
    endTime: string;
    durationMinutes: number;
  }> = [];

  if (config.hasSleeperBerth) {
    // Look for qualifying periods since the shiftStartReference:
    // Period A: >= 7h consecutive sleeper berth
    // Period B: >= 2h (or 3h) consecutive off duty or sleeper berth
    // Combined duration >= 10h
    for (let i = 0; i < sortedLogs.length; i++) {
      const entry = sortedLogs[i];
      if (entry.startDate < shiftStartReference) continue;

      const dur = diffMinutes(entry.startDate, entry.endDate);
      if (entry.status === "SLEEPER_BERTH" && dur >= 7 * 60) {
        splitPeriods.push({
          status: entry.status,
          startTime: entry.startDate.toISOString(),
          endTime: entry.endDate.toISOString(),
          durationMinutes: dur,
        });
      } else if ((entry.status === "OFF_DUTY" || entry.status === "SLEEPER_BERTH") && dur >= 2 * 60) {
        splitPeriods.push({
          status: entry.status,
          startTime: entry.startDate.toISOString(),
          endTime: entry.endDate.toISOString(),
          durationMinutes: dur,
        });
      }
    }

    // Check if any two consecutive split periods sum to >= 10h with at least one >= 7h sleeper berth
    for (let p = 0; p < splitPeriods.length - 1; p++) {
      const p1 = splitPeriods[p];
      const p2 = splitPeriods[p + 1];
      const hasMajorSleeper = p1.status === "SLEEPER_BERTH" && p1.durationMinutes >= 7 * 60 ||
                              p2.status === "SLEEPER_BERTH" && p2.durationMinutes >= 7 * 60;
      if (hasMajorSleeper && p1.durationMinutes + p2.durationMinutes >= 10 * 60) {
        splitSleeperPairingFound = true;
        // In FMCSA split sleeper, qualifying periods do not count against the 14-hour window
        splitSleeperExcludedMinutes = p1.durationMinutes + p2.durationMinutes;
        explanations.push(`Qualifying split-sleeper berth pair identified (${Math.round(p1.durationMinutes / 60)}h / ${Math.round(p2.durationMinutes / 60)}h). Rest hours excluded from 14h driving window.`);
        break;
      }
    }
  }

  /* -------------------------------------------------------------------------- */
  /* 3. CALCULATE CURRENT SHIFT METRICS (11-HOUR DRIVING & 14-HOUR WINDOW)      */
  /* -------------------------------------------------------------------------- */
  const shiftLogs = sortedLogs.filter((l) => l.endDate > shiftStartReference);
  let shiftDrivingMinutes = 0;
  let shiftOnDutyMinutes = 0;
  let firstOnDutyInShift: Date | null = null;

  for (const log of shiftLogs) {
    const effectiveStart = log.startDate < shiftStartReference ? shiftStartReference : log.startDate;
    const dur = diffMinutes(effectiveStart, log.endDate);

    if (log.status === "DRIVING") {
      shiftDrivingMinutes += dur;
      shiftOnDutyMinutes += dur;
      if (!firstOnDutyInShift) firstOnDutyInShift = effectiveStart;
    } else if (log.status === "ON_DUTY_NOT_DRIVING") {
      shiftOnDutyMinutes += dur;
      if (!firstOnDutyInShift) firstOnDutyInShift = effectiveStart;
    }
  }

  // 14-Hour Window Calculation
  // Starts from the first on-duty activity after qualifying rest
  const windowStart = firstOnDutyInShift || shiftStartReference;
  const elapsedWindowMinutesRaw = diffMinutes(windowStart, asOf);
  // Subtract qualifying sleeper berth split if applicable
  const elapsedWindowMinutes = Math.max(0, elapsedWindowMinutesRaw - splitSleeperExcludedMinutes);

  const rawDrivingRemaining = Math.max(0, maxDrivingMinutes - shiftDrivingMinutes);
  const dutyWindowMinutesRemaining = Math.max(0, maxWindowMinutes - elapsedWindowMinutes);
  // May not drive after the end of the 14-consecutive-hour window (49 CFR 395.3(a)(2))
  const drivingMinutesRemaining = Math.min(rawDrivingRemaining, dutyWindowMinutesRemaining);

  /* -------------------------------------------------------------------------- */
  /* 4. CALCULATE 30-MINUTE BREAK COMPLIANCE (49 CFR 395.3(a)(3)(ii))           */
  /* -------------------------------------------------------------------------- */
  // Short-haul drivers are exempt from 30-min break
  let minutesUntilBreakRequired = maxBreakIntervalMinutes;
  if (!isShortHaul) {
    // Find last qualifying break of >= 30 consecutive minutes (OFF_DUTY, SLEEPER_BERTH, or ON_DUTY_NOT_DRIVING)
    let lastBreakEnd: Date = shiftStartReference;
    for (const log of shiftLogs) {
      const dur = diffMinutes(log.startDate, log.endDate);
      if (dur >= 30 && log.status !== "DRIVING") {
        lastBreakEnd = log.endDate;
      }
    }

    // Cumulative driving minutes since that break
    const drivingSinceBreak = shiftLogs
      .filter((l) => l.status === "DRIVING" && l.endDate > lastBreakEnd)
      .reduce((acc, l) => {
        const start = l.startDate < lastBreakEnd ? lastBreakEnd : l.startDate;
        return acc + diffMinutes(start, l.endDate);
      }, 0);

    minutesUntilBreakRequired = Math.max(0, maxBreakIntervalMinutes - drivingSinceBreak);

    if (drivingSinceBreak >= maxBreakIntervalMinutes) {
      if (currentStatus === "DRIVING") {
        violations.push("BREAK_REQUIRED_NOW");
        explanations.push("Driver has accumulated 8 hours of driving without an intervening 30-minute rest break.");
      } else {
        warnings.push("BREAK_APPROACHING");
        explanations.push("Driver requires a 30-minute rest break prior to further commercial driving.");
      }
    } else if (drivingSinceBreak >= 7 * 60) {
      warnings.push("BREAK_APPROACHING");
      explanations.push(`Driver has ${Math.round(minutesUntilBreakRequired)} minutes of driving remaining before a mandatory 30-minute break.`);
    }
  } else {
    explanations.push("Short-haul exemption active: 30-minute break rule waived under 49 CFR 395.1(e)(1).");
  }

  /* -------------------------------------------------------------------------- */
  /* 5. CALCULATE 60/70-HOUR CYCLE LIMIT (49 CFR 395.3(b))                      */
  /* -------------------------------------------------------------------------- */
  // Look back cycleDays (7 or 8 days), or back to last34HourRestartAt if more recent
  const cycleWindowStart = new Date(asOf.getTime() - cycleDays * 24 * 60 * 60 * 1000);
  const effectiveCycleStart = last34HourRestartAt && last34HourRestartAt > cycleWindowStart
    ? last34HourRestartAt
    : cycleWindowStart;

  const cycleLogs = sortedLogs.filter((l) => l.endDate > effectiveCycleStart);
  let cycleOnDutyMinutesAccumulated = 0;

  for (const log of cycleLogs) {
    if (log.status === "DRIVING" || log.status === "ON_DUTY_NOT_DRIVING") {
      const start = log.startDate < effectiveCycleStart ? effectiveCycleStart : log.startDate;
      cycleOnDutyMinutesAccumulated += diffMinutes(start, log.endDate);
    }
  }

  const cycleMinutesRemaining = Math.max(0, cycleLimitMinutes - cycleOnDutyMinutesAccumulated);

  /* -------------------------------------------------------------------------- */
  /* 6. DETECT VIOLATIONS & WARNINGS                                            */
  /* -------------------------------------------------------------------------- */
  if (shiftDrivingMinutes > maxDrivingMinutes) {
    violations.push("DRIVING_LIMIT_EXCEEDED");
    explanations.push(`11-hour driving limit exceeded: Driver has driven ${Math.round(shiftDrivingMinutes / 60)}h ${shiftDrivingMinutes % 60}m in this shift.`);
  } else if (drivingMinutesRemaining <= 60 && drivingMinutesRemaining > 0) {
    warnings.push("DRIVING_LIMIT_APPROACHING");
    explanations.push(`Approaching 11-hour driving limit: ${Math.round(drivingMinutesRemaining)} minutes remaining.`);
  }

  if (elapsedWindowMinutes > maxWindowMinutes) {
    violations.push("DUTY_WINDOW_EXCEEDED");
    explanations.push(`14-hour on-duty window exceeded: Elapsed shift window is ${Math.round(elapsedWindowMinutes / 60)}h ${elapsedWindowMinutes % 60}m.`);
  } else if (dutyWindowMinutesRemaining <= 60 && dutyWindowMinutesRemaining > 0) {
    warnings.push("DUTY_WINDOW_APPROACHING");
    explanations.push(`Approaching 14-hour duty window expiration: ${Math.round(dutyWindowMinutesRemaining)} minutes remaining.`);
  }

  if (cycleOnDutyMinutesAccumulated > cycleLimitMinutes) {
    violations.push("CYCLE_LIMIT_EXCEEDED");
    explanations.push(`Weekly cycle limit exceeded: Driver has accumulated ${Math.round(cycleOnDutyMinutesAccumulated / 60)}h on-duty in past ${cycleDays} days (Limit: ${Math.round(cycleLimitMinutes / 60)}h).`);
  } else if (cycleMinutesRemaining <= 2 * 60 && cycleMinutesRemaining > 0) {
    warnings.push("CYCLE_LIMIT_APPROACHING");
    explanations.push(`Approaching weekly cycle limit: ${Math.round(cycleMinutesRemaining / 60)}h remaining on ${ruleSet.replace("_", "/")} cycle.`);
  }

  if (last34HourRestartAt) {
    explanations.push(`34-hour restart applied on ${last34HourRestartAt.toISOString().slice(0, 16)}. Rolling cycle reset.`);
  }

  if (adverseActive) {
    explanations.push("Adverse driving condition exception active: +2 hours driving limit and on-duty window granted under 49 CFR 395.1(b)(1).");
  }

  return {
    driverId,
    asOfTime,
    currentStatus,
    isStatusActive,
    drivingMinutesRemaining,
    drivingHoursRemaining: Math.round((drivingMinutesRemaining / 60) * 100) / 100,
    dutyWindowMinutesRemaining,
    dutyWindowHoursRemaining: Math.round((dutyWindowMinutesRemaining / 60) * 100) / 100,
    cycleMinutesRemaining,
    cycleHoursRemaining: Math.round((cycleMinutesRemaining / 60) * 100) / 100,
    cycleLimitMinutes,
    cycleOnDutyMinutesAccumulated,
    minutesUntilBreakRequired,
    hoursUntilBreakRequired: Math.round((minutesUntilBreakRequired / 60) * 100) / 100,
    shiftDrivingMinutes,
    shiftOnDutyMinutes,
    last10HourRestAt: last10HourRestEnd ? last10HourRestEnd.toISOString() : null,
    last34HourRestartAt: last34HourRestartAt ? last34HourRestartAt.toISOString() : null,
    splitSleeperEligible: Boolean(config.hasSleeperBerth),
    splitSleeperPairingFound,
    splitPeriods,
    exceptionsApplied: {
      shortHaul: isShortHaul,
      adverseConditions: adverseActive,
      sleeperBerthSplit: splitSleeperPairingFound,
      thirtyFourHourRestart: Boolean(last34HourRestartAt),
    },
    isCompliant: violations.length === 0,
    violations,
    warnings,
    explanations,
    dataSource,
    isEldCertified: false, // Rule: never certify simulated or manual entries
    dataFreshnessStatus,
  };
}

/**
 * Validates duty status transitions for logical continuity (e.g. no overlapping periods)
 */
export function validateDutyStatusSequence(logs: DutyLogEntry[]): {
  isValid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!logs || logs.length <= 1) return { isValid: true, errors };

  const sorted = [...logs].sort(
    (a, b) => toDate(a.startTime).getTime() - toDate(b.startTime).getTime()
  );

  for (let i = 0; i < sorted.length - 1; i++) {
    const current = sorted[i];
    const next = sorted[i + 1];
    const curEnd = current.endTime ? toDate(current.endTime) : null;
    const nextStart = toDate(next.startTime);

    if (curEnd && curEnd > nextStart) {
      errors.push(
        `Overlapping duty log periods detected: Log #${i} ending at ${curEnd.toISOString()} overlaps Log #${i + 1} starting at ${nextStart.toISOString()}`
      );
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}
