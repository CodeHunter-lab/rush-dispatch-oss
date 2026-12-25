import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { evaluateHosAwareTruckLoadMatch } from "@/lib/matching/evaluator";
import { calculateDriverHosStatus, DutyLogEntry, DutyStatus } from "@/lib/hos/calculator";
import { TruckUnit, LoadRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const { searchParams } = new URL(req.url);
    const loadId = searchParams.get("loadId");

    if (!loadId) {
      return NextResponse.json({ error: "loadId query parameter is required" }, { status: 400 });
    }

    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

    const [load, trucks] = await Promise.all([
      prisma.load.findFirst({
        where: { id: loadId, organizationId: orgId },
      }),
      prisma.truck.findMany({
        where: { organizationId: orgId },
        include: {
          drivers: {
            include: {
              dutyLogs: {
                where: { startTime: { gte: fourteenDaysAgo } },
                orderBy: { startTime: "asc" },
              },
            },
          },
        },
        orderBy: { unitNumber: "asc" },
      }),
    ]);

    if (!load) {
      return NextResponse.json({ error: "Load not found" }, { status: 404 });
    }

    // Convert Prisma models to domain types for evaluation
    const domainLoad: LoadRecord = {
      id: load.id,
      refNumber: load.refNumber,
      brokerName: load.brokerName,
      brokerageCompany: load.brokerageCompany,
      rawListingText: load.rawListingText,
      originCity: load.originCity,
      originState: load.originState,
      originZip: load.originZip || undefined,
      destinationCity: load.destinationCity,
      destinationState: load.destinationState,
      destinationZip: load.destinationZip || undefined,
      pickupDate: load.pickupDate,
      pickupTimeWindow: load.pickupTimeWindow || undefined,
      deliveryDate: load.deliveryDate,
      deliveryTimeWindow: load.deliveryTimeWindow || undefined,
      equipmentRequired: load.equipmentRequired as any,
      commodity: load.commodity,
      weightLbs: load.weightLbs,
      loadedMiles: load.loadedMiles,
      loadedMilesProvenance: load.loadedMilesProvenance as any,
      offeredRate: load.offeredRate,
      finalRate: load.finalRate || undefined,
      rateProvenance: load.rateProvenance as any,
      stopsCount: load.stopsCount,
      status: load.status as any,
      assignedTruckId: load.assignedTruckId || undefined,
      assignedDriverId: load.assignedDriverId || undefined,
      specialInstructions: load.specialInstructions || undefined,
      createdAt: load.createdAt.toISOString(),
      updatedAt: load.updatedAt.toISOString(),
    };

    const evaluations = trucks.map((t) => {
      const domainTruck: TruckUnit = {
        id: t.id,
        unitNumber: t.unitNumber,
        name: t.name,
        truckType: t.truckType,
        equipmentType: t.equipmentType as any,
        trailerType: t.trailerType,
        trailerDimensions: t.trailerDimensions || undefined,
        payloadCapacityLbs: t.payloadCapacityLbs,
        currentLocationCity: t.currentLocationCity,
        currentLocationState: t.currentLocationState,
        locationUpdatedAt: t.locationUpdatedAt.toISOString(),
        homeBaseCity: t.homeBaseCity,
        homeBaseState: t.homeBaseState,
        status: t.status as any,
        preferredRegions: t.preferredRegions.split(","),
        maxDeadheadMiles: t.maxDeadheadMiles,
        fuelMpg: t.fuelMpg,
        fuelPricePerGallonDefault: t.fuelPricePerGallonDefault,
        driverCostPerMile: t.driverCostPerMile,
        maintenanceCostPerMile: t.maintenanceCostPerMile,
        insuranceCostPerMile: t.insuranceCostPerMile,
        notes: t.notes || undefined,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
      };

      // Resolve driver assigned to this truck with computed HOS
      const rawDriver = t.drivers && t.drivers.length > 0 ? t.drivers[0] : null;
      let driverWithHos: any = null;

      if (rawDriver) {
        const dutyLogEntries: DutyLogEntry[] = (rawDriver.dutyLogs || []).map((l) => ({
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
          rawDriver.id,
          dutyLogEntries,
          {
            hosRuleSet: (rawDriver.hosRuleSet as any) || "70_8",
            isShortHaul: rawDriver.isShortHaul,
            hasSleeperBerth: rawDriver.hasSleeperBerth,
            adverseConditionsActive: rawDriver.adverseConditionsActive,
          },
          new Date()
        );

        driverWithHos = {
          id: rawDriver.id,
          fullName: rawDriver.fullName,
          isAvailable: rawDriver.isAvailable,
          assignedTruckId: t.id,
          hosStatus,
        };
      }

      const evalResult = evaluateHosAwareTruckLoadMatch(domainTruck, domainLoad, driverWithHos);
      return {
        truck: t,
        ...evalResult,
      };
    });

    return NextResponse.json({
      load,
      evaluations,
    });
  } catch (error) {
    console.error("Error in deterministic matching API:", error);
    return NextResponse.json({ error: "Matching calculation failed" }, { status: 500 });
  }
}
