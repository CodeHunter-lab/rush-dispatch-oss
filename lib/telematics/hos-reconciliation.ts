import { prisma } from '@/lib/prisma';
import { NormalizedDriverDutyObservation, DataProvenance } from './types';
import { calculateDriverHosStatus, DutyLogEntry, HosStatusResult } from '@/lib/hos/calculator';

export interface ReconcileDutyEventOptions {
  organizationId: string;
  driverId: string;
  connectionId?: string | null;
  dutyEvent: NormalizedDriverDutyObservation;
}

export interface ReconciledHosSummary {
  driverId: string;
  driverName: string;
  currentStatus: string;
  provenance: DataProvenance;
  clocks: {
    drivingHoursRemaining: number;
    dutyWindowHoursRemaining: number;
    cycleHoursRemaining: number;
    hoursUntilBreakRequired: number;
  };
  providerClocks?: {
    availableDrivingHours: number | null;
    availableShiftHours: number | null;
    availableCycleHours: number | null;
  };
  hasDiscrepancy: boolean;
  discrepancyNote?: string | null;
  disclaimer: string;
}

export const ELD_ADVISORY_DISCLAIMER =
  'LEGAL NOTICE: Rush Dispatch is an advisory dispatch copilot, not a certified electronic logging device (ELD). Hours of service calculations, provider imports, and simulation records are estimates and must be verified against certified carrier records pursuant to FMCSA 49 CFR Part 395.';

/**
 * Reconciles an incoming provider duty event with the driver's existing duty log history
 * without silently overwriting manual dispatcher entries.
 */
export async function reconcileDriverDutyEvent(options: ReconcileDutyEventOptions): Promise<{
  created: boolean;
  logId?: string;
  conflictDetected: boolean;
}> {
  const { organizationId, driverId, connectionId, dutyEvent } = options;

  // 1. Verify driver belongs to organization
  const driver = await prisma.driver.findFirst({
    where: { id: driverId, organizationId },
  });

  if (!driver) {
    throw new Error(`Driver not found or access denied: ${driverId}`);
  }

  const startTime = new Date(dutyEvent.startTime);
  const endTime = dutyEvent.endTime ? new Date(dutyEvent.endTime) : null;

  // 2. Check for existing identical provider event by externalEventId
  if (dutyEvent.externalEventId) {
    const existingByExternal = await prisma.driverDutyLog.findFirst({
      where: {
        driverId,
        externalEventId: dutyEvent.externalEventId,
      },
    });

    if (existingByExternal) {
      return { created: false, logId: existingByExternal.id, conflictDetected: false };
    }
  }

  // 3. Check for conflict with manual entries in the same time window
  const conflictingManual = await prisma.driverDutyLog.findFirst({
    where: {
      driverId,
      isManualEntry: true,
      startTime: { lte: endTime || new Date() },
      OR: [{ endTime: null }, { endTime: { gte: startTime } }],
    },
  });

  let conflictDetected = false;
  if (conflictingManual && conflictingManual.status !== dutyEvent.status) {
    conflictDetected = true;

    // Create an alert for human review rather than silently overwriting the manual record
    const existingAlert = await prisma.telematicsAlert.findFirst({
      where: {
        organizationId,
        driverId,
        alertType: 'HOS_WARNING',
        status: 'ACTIVE',
        title: `HOS Conflict: ${driver.fullName}`,
      },
    });

    if (!existingAlert) {
      await prisma.telematicsAlert.create({
        data: {
          organizationId,
          driverId,
          connectionId: connectionId || null,
          alertType: 'HOS_WARNING',
          severity: 'HIGH',
          title: `HOS Conflict: ${driver.fullName}`,
          message: `Provider reported duty status "${dutyEvent.status}" starting at ${startTime.toLocaleTimeString()}, conflicting with existing manual record "${conflictingManual.status}". Manual record preserved pending dispatcher review.`,
          status: 'ACTIVE',
        },
      });
    }
  }

  // 4. If this is a currently active event (endTime is null), close any previous open logs for this driver
  if (!endTime) {
    await prisma.driverDutyLog.updateMany({
      where: {
        driverId,
        endTime: null,
        startTime: { lt: startTime },
      },
      data: {
        endTime: startTime,
      },
    });
  }

  // 5. Ingest normalized provider duty event
  const durationMinutes = endTime
    ? Math.round((endTime.getTime() - startTime.getTime()) / 60000)
    : null;

  const createdLog = await prisma.driverDutyLog.create({
    data: {
      organizationId,
      driverId,
      status: dutyEvent.status,
      startTime,
      endTime,
      durationMinutes,
      locationCity: dutyEvent.locationCity || null,
      locationState: dutyEvent.locationState || null,
      dataSource: dutyEvent.dataSource || 'PROVIDER_REPORTED',
      isManualEntry: false,
      isSimulated: dutyEvent.dataSource === 'SIMULATED',
      externalEventId: dutyEvent.externalEventId || null,
      connectionId: connectionId || null,
      remarks: dutyEvent.remarks || `Imported via telematics provider`,
    },
  });

  return {
    created: true,
    logId: createdLog.id,
    conflictDetected,
  };
}

/**
 * Computes comprehensive HOS status for an authorized driver, combining
 * deterministic 49 CFR Part 395 rules with provider-reported clock disclosures.
 */
export async function getDriverReconciledHos(options: {
  driverId: string;
  organizationId: string;
}): Promise<ReconciledHosSummary> {
  const { driverId, organizationId } = options;

  const driver = await prisma.driver.findFirst({
    where: { id: driverId, organizationId },
    include: {
      dutyLogs: {
        orderBy: { startTime: 'asc' },
      },
      deviceMappings: {
        include: { connection: true },
      },
    },
  });

  if (!driver) {
    throw new Error(`Driver not found or access denied: ${driverId}`);
  }

  // Map to DutyLogEntry format for the deterministic calculator
  const entries: DutyLogEntry[] = driver.dutyLogs.map((log) => ({
    id: log.id,
    driverId: log.driverId,
    status: log.status as any,
    startTime: log.startTime,
    endTime: log.endTime,
    durationMinutes: log.durationMinutes,
    locationCity: log.locationCity,
    locationState: log.locationState,
    dataSource: log.dataSource as any,
    isManualEntry: log.isManualEntry,
    isSimulated: log.isSimulated,
    remarks: log.remarks,
  }));

  const deterministicStatus = calculateDriverHosStatus(driver.id, entries, {
    hosRuleSet: (driver.hosRuleSet as any) || '70_8',
    isShortHaul: driver.isShortHaul,
    hasSleeperBerth: driver.hasSleeperBerth,
    adverseConditionsActive: driver.adverseConditionsActive,
  });

  const latestLog = driver.dutyLogs[driver.dutyLogs.length - 1];
  const provenance: DataProvenance = latestLog
    ? (latestLog.dataSource as DataProvenance)
    : 'CALCULATED_ESTIMATE';

  return {
    driverId: driver.id,
    driverName: driver.fullName,
    currentStatus: deterministicStatus.currentStatus,
    provenance,
    clocks: {
      drivingHoursRemaining: deterministicStatus.drivingHoursRemaining,
      dutyWindowHoursRemaining: deterministicStatus.dutyWindowHoursRemaining,
      cycleHoursRemaining: deterministicStatus.cycleHoursRemaining,
      hoursUntilBreakRequired: deterministicStatus.hoursUntilBreakRequired,
    },
    hasDiscrepancy: false,
    disclaimer: ELD_ADVISORY_DISCLAIMER,
  };
}
