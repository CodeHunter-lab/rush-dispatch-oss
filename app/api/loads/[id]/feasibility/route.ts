import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { calculateTripFeasibility, TripLoadInput } from "@/lib/scheduling/feasibility";
import { calculateDriverHosStatus, DutyLogEntry, DutyStatus } from "@/lib/hos/calculator";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId();
    const load = await prisma.load.findFirst({
      where: { id: params.id, organizationId: orgId },
      include: {
        assignedTruck: true,
        assignedDriver: {
          include: {
            dutyLogs: {
              where: {
                startTime: {
                  gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
                },
              },
              orderBy: { startTime: "asc" },
            },
          },
        },
      },
    });

    if (!load) {
      return NextResponse.json({ error: "Load not found" }, { status: 404 });
    }

    let driverHos: any = null;
    if (load.assignedDriver) {
      const dutyLogEntries: DutyLogEntry[] = (load.assignedDriver.dutyLogs || []).map((l) => ({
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
        load.assignedDriver.id,
        dutyLogEntries,
        {
          hosRuleSet: (load.assignedDriver.hosRuleSet as any) || "70_8",
          isShortHaul: load.assignedDriver.isShortHaul,
          hasSleeperBerth: load.assignedDriver.hasSleeperBerth,
          adverseConditionsActive: load.assignedDriver.adverseConditionsActive,
        },
        new Date()
      );

      driverHos = {
        drivingHoursRemaining: hosStatus.drivingHoursRemaining,
        dutyWindowHoursRemaining: hosStatus.dutyWindowHoursRemaining,
        cycleHoursRemaining: hosStatus.cycleHoursRemaining,
        hoursUntilBreakRequired: hosStatus.hoursUntilBreakRequired,
        isShortHaul: load.assignedDriver.isShortHaul,
        hasSleeperBerth: load.assignedDriver.hasSleeperBerth,
      };
    }

    const tripInput: TripLoadInput = {
      id: load.id,
      refNumber: load.refNumber,
      originCity: load.originCity,
      originState: load.originState,
      destinationCity: load.destinationCity,
      destinationState: load.destinationState,
      pickupDate: load.pickupDate,
      pickupTimeWindow: load.pickupTimeWindow,
      deliveryDate: load.deliveryDate,
      deliveryTimeWindow: load.deliveryTimeWindow,
      loadedMiles: load.loadedMiles,
    };

    const feasibility = calculateTripFeasibility(tripInput, driverHos);

    return NextResponse.json({
      loadId: load.id,
      refNumber: load.refNumber,
      feasibility,
      assignedDriver: load.assignedDriver
        ? {
            id: load.assignedDriver.id,
            fullName: load.assignedDriver.fullName,
            homeBase: load.assignedDriver.homeBase,
          }
        : null,
      assignedTruck: load.assignedTruck
        ? {
            id: load.assignedTruck.id,
            unitNumber: load.assignedTruck.unitNumber,
          }
        : null,
    });
  } catch (error: any) {
    if (error?.message?.includes("Unauthorized")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to calculate trip feasibility" }, { status: 500 });
  }
}
