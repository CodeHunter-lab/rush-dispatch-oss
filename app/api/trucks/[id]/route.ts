import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const truck = await prisma.truck.findFirst({
      where: { id: params.id, organizationId: orgId },
      include: { drivers: true, loads: true },
    });
    if (!truck) return NextResponse.json({ error: "Truck not found" }, { status: 404 });
    return NextResponse.json(truck);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch truck" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const body = await req.json();

    const existing = await prisma.truck.findFirst({
      where: { id: params.id, organizationId: orgId },
    });
    if (!existing) return NextResponse.json({ error: "Truck not found" }, { status: 404 });

    const updated = await prisma.truck.update({
      where: { id: params.id },
      data: {
        name: body.name ?? existing.name,
        truckType: body.truckType ?? existing.truckType,
        equipmentType: body.equipmentType ?? existing.equipmentType,
        trailerType: body.trailerType ?? existing.trailerType,
        payloadCapacityLbs:
          body.payloadCapacityLbs !== undefined
            ? Number(body.payloadCapacityLbs)
            : existing.payloadCapacityLbs,
        currentLocationCity: body.currentLocationCity ?? existing.currentLocationCity,
        currentLocationState: body.currentLocationState
          ? body.currentLocationState.toUpperCase()
          : existing.currentLocationState,
        homeBaseCity: body.homeBaseCity ?? existing.homeBaseCity,
        homeBaseState: body.homeBaseState
          ? body.homeBaseState.toUpperCase()
          : existing.homeBaseState,
        status: body.status ?? existing.status,
        maxDeadheadMiles:
          body.maxDeadheadMiles !== undefined
            ? Number(body.maxDeadheadMiles)
            : existing.maxDeadheadMiles,
        fuelMpg: body.fuelMpg !== undefined ? Number(body.fuelMpg) : existing.fuelMpg,
        driverCostPerMile:
          body.driverCostPerMile !== undefined
            ? Number(body.driverCostPerMile)
            : existing.driverCostPerMile,
        notes: body.notes !== undefined ? body.notes : existing.notes,
        locationUpdatedAt: new Date(),
      },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "TRUCK",
      entityId: updated.id,
      action: "UPDATE",
      details: { changes: body },
    });

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json({ error: "Failed to update truck" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const existing = await prisma.truck.findFirst({
      where: { id: params.id, organizationId: orgId },
      include: { loads: { where: { status: { in: ["BOOKED", "DISPATCHED", "IN_TRANSIT"] } } } },
    });

    if (!existing) return NextResponse.json({ error: "Truck not found" }, { status: 404 });

    if (existing.loads.length > 0) {
      return NextResponse.json(
        { error: `Cannot delete Unit #${existing.unitNumber} while it is assigned to active loads in transit.` },
        { status: 400 }
      );
    }

    // Safely unassign any foreign key dependencies before deleting
    await prisma.driver.updateMany({
      where: { assignedTruckId: params.id },
      data: { assignedTruckId: null },
    });
    await prisma.task.updateMany({
      where: { relatedTruckId: params.id },
      data: { relatedTruckId: null },
    });

    await prisma.truck.delete({ where: { id: params.id } });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "TRUCK",
      entityId: params.id,
      action: "DELETE",
      details: { unitNumber: existing.unitNumber },
    });

    return NextResponse.json({ success: true, message: `Unit #${existing.unitNumber} removed.` });
  } catch (error) {
    return NextResponse.json({ error: "Failed to delete truck" }, { status: 500 });
  }
}
