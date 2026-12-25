import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { checkFeatureEntitlement } from "@/lib/billing/entitlements";
import { logAuditEvent } from "@/lib/audit/logger";
import { z } from "zod";

export const dynamic = "force-dynamic";

const createDriverSchema = z.object({
  fullName: z.string().min(2, "Full name is required"),
  phone: z.string().min(7, "Phone number is required"),
  email: z.string().email().optional().or(z.literal("")),
  assignedTruckId: z.string().optional().nullable(),
  isAvailable: z.boolean().default(true),
  currentLocation: z.string().optional(),
  homeBase: z.string().min(1, "Home base is required"),
  licenseVerified: z.boolean().default(false),
  medicalCertVerified: z.boolean().default(false),
  notes: z.string().optional(),
  hosRuleSet: z.enum(["70_8", "60_7"]).optional().default("70_8"),
  isShortHaul: z.boolean().optional().default(false),
  hasSleeperBerth: z.boolean().optional().default(true),
  adverseConditionsActive: z.boolean().optional().default(false),
});

import { calculateDriverHosStatus, DutyLogEntry, DutyStatus } from "@/lib/hos/calculator";

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    const drivers = await prisma.driver.findMany({
      where: { organizationId: orgId },
      include: {
        assignedTruck: true,
        dutyLogs: {
          where: { startTime: { gte: fourteenDaysAgo } },
          orderBy: { startTime: "asc" },
        },
      },
      orderBy: { fullName: "asc" },
    });

    const driversWithHos = drivers.map((driver) => {
      const dutyLogEntries: DutyLogEntry[] = driver.dutyLogs.map((l) => ({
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

      const { dutyLogs, ...driverData } = driver;
      return {
        ...driverData,
        hosStatus,
      };
    });

    return NextResponse.json(driversWithHos);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch drivers" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const body = await req.json();
    const validated = createDriverSchema.parse(body);

    // Phase 9.3: Entitlement limit check
    const entitlement = await checkFeatureEntitlement(orgId, "DRIVER");
    if (!entitlement.allowed) {
      return NextResponse.json(
        { error: entitlement.reason, code: "ENTITLEMENT_LIMIT_REACHED", limit: entitlement.limit },
        { status: 403 }
      );
    }

    const driver = await prisma.driver.create({
      data: {
        organizationId: orgId,
        fullName: validated.fullName,
        phone: validated.phone,
        email: validated.email || null,
        assignedTruckId: validated.assignedTruckId || null,
        isAvailable: validated.isAvailable,
        currentLocation: validated.currentLocation,
        homeBase: validated.homeBase,
        licenseVerified: validated.licenseVerified,
        medicalCertVerified: validated.medicalCertVerified,
        notes: validated.notes,
        hosRuleSet: validated.hosRuleSet,
        isShortHaul: validated.isShortHaul,
        hasSleeperBerth: validated.hasSleeperBerth,
        adverseConditionsActive: validated.adverseConditionsActive,
      },
      include: { assignedTruck: true },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "DRIVER",
      entityId: driver.id,
      action: "CREATE",
      details: { fullName: driver.fullName },
    });

    return NextResponse.json(driver, { status: 201 });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to create driver record" }, { status: 500 });
  }
}
