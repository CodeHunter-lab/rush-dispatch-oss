import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const { truckId, driverId } = await req.json();

    const load = await prisma.load.findFirst({
      where: { id: params.id, organizationId: orgId },
    });
    if (!load) return NextResponse.json({ error: "Load not found" }, { status: 404 });

    // Handle unassignment atomically
    if (!truckId) {
      const txOps: any[] = [
        prisma.load.update({
          where: { id: params.id },
          data: {
            assignedTruckId: null,
            assignedDriverId: null,
            status: "UNDER_REVIEW",
          },
        }),
        prisma.loadStatusHistory.create({
          data: {
            loadId: params.id,
            previousStatus: load.status,
            newStatus: "UNDER_REVIEW",
            reason: "Unassigned truck and driver",
            changedBy: "Dispatcher",
          },
        }),
      ];
      if (load.assignedTruckId) {
        txOps.push(
          prisma.truck.update({
            where: { id: load.assignedTruckId },
            data: { status: "AVAILABLE" },
          })
        );
      }
      const [unassigned] = await prisma.$transaction(txOps);
      return NextResponse.json(unassigned);
    }

    // Verify truck
    const truck = await prisma.truck.findFirst({
      where: { id: truckId, organizationId: orgId },
      include: { drivers: true },
    });
    if (!truck) return NextResponse.json({ error: "Selected truck not found" }, { status: 404 });

    // Verify driver belongs to this organization if explicitly provided
    if (driverId) {
      const driver = await prisma.driver.findFirst({
        where: { id: driverId, organizationId: orgId },
      });
      if (!driver) {
        return NextResponse.json({ error: "Selected driver not found" }, { status: 404 });
      }
    }

    // Validate physical compatibility
    if (truck.equipmentType !== load.equipmentRequired) {
      return NextResponse.json(
        {
          error: `Incompatible Equipment Blocker: Unit #${truck.unitNumber} is ${truck.equipmentType}, but load requires ${load.equipmentRequired}.`,
        },
        { status: 400 }
      );
    }

    if (truck.payloadCapacityLbs < load.weightLbs) {
      return NextResponse.json(
        {
          error: `Overweight Blocker: Load weight (${load.weightLbs.toLocaleString()} lbs) exceeds Unit #${truck.unitNumber}'s capacity (${truck.payloadCapacityLbs.toLocaleString()} lbs).`,
        },
        { status: 400 }
      );
    }

    // Assign truck and driver atomically (and release previous truck if reassigned)
    const assignTx: any[] = [
      prisma.load.update({
        where: { id: params.id },
        data: {
          assignedTruckId: truckId,
          assignedDriverId: driverId || truck.drivers?.[0]?.id || null,
          status: "BOOKED",
        },
        include: { assignedTruck: true, assignedDriver: true },
      }),
      prisma.truck.update({
        where: { id: truckId },
        data: { status: "RESERVED" },
      }),
      prisma.loadStatusHistory.create({
        data: {
          loadId: params.id,
          previousStatus: load.status,
          newStatus: "BOOKED",
          reason: `Assigned to Unit #${truck.unitNumber}`,
          changedBy: "Dispatcher",
        },
      }),
    ];

    if (load.assignedTruckId && load.assignedTruckId !== truckId) {
      assignTx.push(
        prisma.truck.update({
          where: { id: load.assignedTruckId },
          data: { status: "AVAILABLE" },
        })
      );
    }

    const [updatedLoad] = await prisma.$transaction(assignTx);

    await logAuditEvent({
      organizationId: orgId,
      entityType: "LOAD",
      entityId: load.id,
      action: "ASSIGN",
      details: { truckUnit: truck.unitNumber, driverId },
    });

    return NextResponse.json(updatedLoad);
  } catch (error) {
    console.error("Error assigning load:", error);
    return NextResponse.json({ error: "Failed to assign truck to load" }, { status: 500 });
  }
}
