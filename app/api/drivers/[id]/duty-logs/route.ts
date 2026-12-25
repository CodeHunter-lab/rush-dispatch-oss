import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";
import { calculateDriverHosStatus, DutyLogEntry, DutyStatus } from "@/lib/hos/calculator";
import { z } from "zod";

export const dynamic = "force-dynamic";

const dutyLogSchema = z.object({
  status: z.enum(["OFF_DUTY", "SLEEPER_BERTH", "DRIVING", "ON_DUTY_NOT_DRIVING"]),
  startTime: z.string().min(1, "Start time is required"),
  endTime: z.string().optional().nullable(),
  locationCity: z.string().optional().nullable(),
  locationState: z.string().optional().nullable(),
  remarks: z.string().max(500).optional().nullable(),
  isSimulated: z.boolean().default(false),
  dataSource: z.enum(["MANUAL", "SIMULATED", "ELD_MOCK"]).default("MANUAL"),
});

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId();
    const driver = await prisma.driver.findFirst({
      where: { id: params.id, organizationId: orgId },
      include: { assignedTruck: true },
    });

    if (!driver) {
      return NextResponse.json({ error: "Driver not found" }, { status: 404 });
    }

    // Fetch duty logs for the past 14 days
    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    const logs = await prisma.driverDutyLog.findMany({
      where: {
        driverId: driver.id,
        organizationId: orgId,
        startTime: { gte: fourteenDaysAgo },
      },
      orderBy: { startTime: "asc" },
    });

    // Compute deterministic HOS status
    const dutyLogEntries: DutyLogEntry[] = logs.map((l) => ({
      id: l.id,
      driverId: l.driverId,
      status: l.status as DutyStatus,
      startTime: l.startTime,
      endTime: l.endTime,
      durationMinutes: l.durationMinutes,
      locationCity: l.locationCity,
      locationState: l.locationState,
      dataSource: l.dataSource as any,
      isManualEntry: l.isManualEntry,
      isSimulated: l.isSimulated,
      remarks: l.remarks,
    }));

    const hosStatus = calculateDriverHosStatus(
      driver.id,
      dutyLogEntries,
      {
        hosRuleSet: (driver.hosRuleSet as any) || "70_8",
        isShortHaul: driver.isShortHaul,
        hasSleeperBerth: driver.hasSleeperBerth,
        adverseConditionsActive: driver.adverseConditionsActive,
      },
      new Date()
    );

    return NextResponse.json({
      driver: {
        id: driver.id,
        fullName: driver.fullName,
        homeBase: driver.homeBase,
        isAvailable: driver.isAvailable,
        hosRuleSet: driver.hosRuleSet,
        isShortHaul: driver.isShortHaul,
        hasSleeperBerth: driver.hasSleeperBerth,
        adverseConditionsActive: driver.adverseConditionsActive,
        assignedTruck: driver.assignedTruck
          ? {
              id: driver.assignedTruck.id,
              unitNumber: driver.assignedTruck.unitNumber,
              equipmentType: driver.assignedTruck.equipmentType,
            }
          : null,
      },
      logs,
      hosStatus,
    });
  } catch (error: any) {
    if (error?.message?.includes("Unauthorized")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to retrieve driver duty logs" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId();
    const driver = await prisma.driver.findFirst({
      where: { id: params.id, organizationId: orgId },
    });

    if (!driver) {
      return NextResponse.json({ error: "Driver not found" }, { status: 404 });
    }

    const body = await req.json();
    const validated = dutyLogSchema.parse(body);

    const startDate = new Date(validated.startTime);
    const endDate = validated.endTime ? new Date(validated.endTime) : null;

    if (endDate && endDate < startDate) {
      return NextResponse.json(
        { error: "Duty status end time cannot precede start time." },
        { status: 400 }
      );
    }

    // If there is an active ongoing status (endTime == null), close it at startDate
    const activeOngoing = await prisma.driverDutyLog.findFirst({
      where: {
        driverId: driver.id,
        organizationId: orgId,
        endTime: null,
      },
    });

    if (activeOngoing && activeOngoing.startTime < startDate) {
      const dur = Math.max(
        0,
        Math.floor((startDate.getTime() - activeOngoing.startTime.getTime()) / (1000 * 60))
      );
      await prisma.driverDutyLog.update({
        where: { id: activeOngoing.id },
        data: {
          endTime: startDate,
          durationMinutes: dur,
        },
      });
    }

    const durationMinutes = endDate
      ? Math.max(0, Math.floor((endDate.getTime() - startDate.getTime()) / (1000 * 60)))
      : null;

    const newLog = await prisma.driverDutyLog.create({
      data: {
        organizationId: orgId,
        driverId: driver.id,
        status: validated.status,
        startTime: startDate,
        endTime: endDate,
        durationMinutes,
        locationCity: validated.locationCity || null,
        locationState: validated.locationState || null,
        remarks: validated.remarks || null,
        dataSource: validated.dataSource,
        isManualEntry: validated.dataSource === "MANUAL",
        isSimulated: validated.isSimulated || validated.dataSource === "SIMULATED",
      },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "DRIVER_DUTY_LOG",
      entityId: newLog.id,
      action: "CREATE",
      details: {
        driverId: driver.id,
        status: validated.status,
        dataSource: validated.dataSource,
        isSimulated: newLog.isSimulated,
      },
    });

    // Recompute HOS status
    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    const recentLogs = await prisma.driverDutyLog.findMany({
      where: {
        driverId: driver.id,
        organizationId: orgId,
        startTime: { gte: fourteenDaysAgo },
      },
      orderBy: { startTime: "asc" },
    });

    const dutyLogEntries: DutyLogEntry[] = recentLogs.map((l) => ({
      id: l.id,
      driverId: l.driverId,
      status: l.status as DutyStatus,
      startTime: l.startTime,
      endTime: l.endTime,
      durationMinutes: l.durationMinutes,
      dataSource: l.dataSource as any,
      isManualEntry: l.isManualEntry,
      isSimulated: l.isSimulated,
      remarks: l.remarks,
    }));

    const hosStatus = calculateDriverHosStatus(
      driver.id,
      dutyLogEntries,
      {
        hosRuleSet: (driver.hosRuleSet as any) || "70_8",
        isShortHaul: driver.isShortHaul,
        hasSleeperBerth: driver.hasSleeperBerth,
        adverseConditionsActive: driver.adverseConditionsActive,
      },
      new Date()
    );

    return NextResponse.json(
      { log: newLog, hosStatus },
      { status: 201 }
    );
  } catch (error: any) {
    if (error?.message?.includes("Unauthorized")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.errors[0]?.message },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: "Failed to create duty log" }, { status: 500 });
  }
}
