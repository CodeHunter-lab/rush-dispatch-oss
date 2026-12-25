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
    const load = await prisma.load.findFirst({
      where: { id: params.id, organizationId: orgId },
      include: {
        assignedTruck: true,
        assignedDriver: true,
        statusHistory: { orderBy: { createdAt: "desc" } },
        documents: true,
        invoices: true,
        tasks: true,
      },
    });

    if (!load) return NextResponse.json({ error: "Load not found" }, { status: 404 });
    return NextResponse.json(load);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch load details" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const body = await req.json();

    const existing = await prisma.load.findFirst({
      where: { id: params.id, organizationId: orgId },
    });
    if (!existing) return NextResponse.json({ error: "Load not found" }, { status: 404 });

    const updated = await prisma.load.update({
      where: { id: params.id },
      data: {
        brokerName: body.brokerName ?? existing.brokerName,
        brokerageCompany: body.brokerageCompany ?? existing.brokerageCompany,
        brokerPhone: body.brokerPhone ?? existing.brokerPhone,
        brokerEmail: body.brokerEmail ?? existing.brokerEmail,
        originCity: body.originCity ?? existing.originCity,
        originState: body.originState ? body.originState.toUpperCase() : existing.originState,
        destinationCity: body.destinationCity ?? existing.destinationCity,
        destinationState: body.destinationState ? body.destinationState.toUpperCase() : existing.destinationState,
        pickupDate: body.pickupDate ?? existing.pickupDate,
        pickupTimeWindow: body.pickupTimeWindow ?? existing.pickupTimeWindow,
        deliveryDate: body.deliveryDate ?? existing.deliveryDate,
        deliveryTimeWindow: body.deliveryTimeWindow ?? existing.deliveryTimeWindow,
        equipmentRequired: body.equipmentRequired ?? existing.equipmentRequired,
        commodity: body.commodity ?? existing.commodity,
        weightLbs: body.weightLbs !== undefined ? Number(body.weightLbs) : existing.weightLbs,
        loadedMiles: body.loadedMiles !== undefined ? Number(body.loadedMiles) : existing.loadedMiles,
        loadedMilesProvenance: body.loadedMilesProvenance ?? existing.loadedMilesProvenance,
        offeredRate: body.offeredRate !== undefined ? Number(body.offeredRate) : existing.offeredRate,
        finalRate: body.finalRate !== undefined ? (body.finalRate !== null ? Number(body.finalRate) : null) : existing.finalRate,
        rateProvenance: body.rateProvenance ?? existing.rateProvenance,
        specialInstructions: body.specialInstructions ?? existing.specialInstructions,
      },
      include: { assignedTruck: true, assignedDriver: true },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "LOAD",
      entityId: updated.id,
      action: "UPDATE",
      details: { changes: body },
    });

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json({ error: "Failed to update load record" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const existing = await prisma.load.findFirst({
      where: { id: params.id, organizationId: orgId },
    });
    if (!existing) return NextResponse.json({ error: "Load not found" }, { status: 404 });

    // Prevent deleting loads that are currently rolling in transit
    if (existing.status === "DISPATCHED" || existing.status === "IN_TRANSIT") {
      return NextResponse.json(
        { error: `Cannot delete Load ${existing.refNumber} while it is actively in transit. Complete or cancel it first.` },
        { status: 400 }
      );
    }

    // If load was assigned to a truck, release the truck back to AVAILABLE
    if (existing.assignedTruckId) {
      await prisma.truck.update({
        where: { id: existing.assignedTruckId },
        data: { status: "AVAILABLE" },
      });
    }

    // Safely delete dependent records
    await prisma.loadStatusHistory.deleteMany({ where: { loadId: params.id } });
    await prisma.task.deleteMany({ where: { relatedLoadId: params.id } });
    await prisma.document.updateMany({ where: { loadId: params.id }, data: { loadId: null } });
    await prisma.invoice.deleteMany({ where: { loadId: params.id } });
    await prisma.financialTransaction.deleteMany({ where: { loadId: params.id } });

    await prisma.load.delete({ where: { id: params.id } });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "LOAD",
      entityId: params.id,
      action: "DELETE",
      details: { refNumber: existing.refNumber },
    });

    return NextResponse.json({ success: true, message: `Load ${existing.refNumber} deleted.` });
  } catch (error) {
    return NextResponse.json({ error: "Failed to delete load" }, { status: 500 });
  }
}
