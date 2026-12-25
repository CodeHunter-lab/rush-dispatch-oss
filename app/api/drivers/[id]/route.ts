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
    const driver = await prisma.driver.findFirst({
      where: { id: params.id, organizationId: orgId },
      include: { assignedTruck: true, dutyLogs: { take: 5, orderBy: { startTime: "desc" } } },
    });
    if (!driver) return NextResponse.json({ error: "Driver not found" }, { status: 404 });
    return NextResponse.json(driver);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch driver" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const body = await req.json();

    const existing = await prisma.driver.findFirst({
      where: { id: params.id, organizationId: orgId },
    });
    if (!existing) return NextResponse.json({ error: "Driver not found" }, { status: 404 });

    const updated = await prisma.driver.update({
      where: { id: params.id },
      data: {
        fullName: body.fullName ?? existing.fullName,
        phone: body.phone ?? existing.phone,
        email: body.email !== undefined ? body.email : existing.email,
        assignedTruckId: body.assignedTruckId !== undefined ? body.assignedTruckId : existing.assignedTruckId,
        isAvailable: body.isAvailable ?? existing.isAvailable,
        homeBase: body.homeBase ?? existing.homeBase,
        licenseVerified: body.licenseVerified ?? existing.licenseVerified,
        medicalCertVerified: body.medicalCertVerified ?? existing.medicalCertVerified,
        notes: body.notes ?? existing.notes,
        hosRuleSet: body.hosRuleSet ?? existing.hosRuleSet,
        isShortHaul: body.isShortHaul !== undefined ? body.isShortHaul : existing.isShortHaul,
        hasSleeperBerth: body.hasSleeperBerth !== undefined ? body.hasSleeperBerth : existing.hasSleeperBerth,
        adverseConditionsActive: body.adverseConditionsActive !== undefined ? body.adverseConditionsActive : existing.adverseConditionsActive,
      },
      include: { assignedTruck: true },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "DRIVER",
      entityId: updated.id,
      action: "UPDATE",
      details: { changes: body },
    });

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json({ error: "Failed to update driver" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const existing = await prisma.driver.findFirst({
      where: { id: params.id, organizationId: orgId },
      include: { loads: { where: { status: { in: ["BOOKED", "DISPATCHED", "IN_TRANSIT"] } } } },
    });
    if (!existing) return NextResponse.json({ error: "Driver not found" }, { status: 404 });

    if (existing.loads && existing.loads.length > 0) {
      return NextResponse.json(
        { error: `Cannot delete driver ${existing.fullName} while assigned to active loads in transit.` },
        { status: 400 }
      );
    }

    // Safely unassign non-active loads and documents
    await prisma.load.updateMany({
      where: { assignedDriverId: params.id },
      data: { assignedDriverId: null },
    });
    await prisma.document.updateMany({
      where: { driverId: params.id },
      data: { driverId: null },
    });

    await prisma.driver.delete({ where: { id: params.id } });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "DRIVER",
      entityId: params.id,
      action: "DELETE",
      details: { fullName: existing.fullName },
    });

    return NextResponse.json({ success: true, message: `Driver ${existing.fullName} removed.` });
  } catch (error) {
    return NextResponse.json({ error: "Failed to delete driver" }, { status: 500 });
  }
}
