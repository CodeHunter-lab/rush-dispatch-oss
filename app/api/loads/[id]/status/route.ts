import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";

const VALID_LOAD_STATUSES = new Set([
  "AVAILABLE",
  "UNDER_REVIEW",
  "BOOKED",
  "DISPATCHED",
  "IN_TRANSIT",
  "DELIVERED",
  "INVOICED",
  "PAID",
  "CANCELLED_TONU",
  "COMPLETED",
]);

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const { status, reason, changedBy } = await req.json();

    if (!status || !VALID_LOAD_STATUSES.has(status)) {
      return NextResponse.json(
        { error: `Invalid or missing target status: ${status || "(empty)"}` },
        { status: 400 }
      );
    }

    const load = await prisma.load.findFirst({
      where: { id: params.id, organizationId: orgId },
      include: { assignedTruck: true },
    });

    if (!load) {
      return NextResponse.json({ error: "Load not found" }, { status: 404 });
    }

    const previousStatus = load.status;

    // Use Prisma transaction to ensure load status, history, and truck status stay synchronized atomically
    const txOps: any[] = [
      prisma.load.update({
        where: { id: params.id },
        data: { status },
      }),
      prisma.loadStatusHistory.create({
        data: {
          loadId: params.id,
          previousStatus,
          newStatus: status,
          reason: reason || `Dispatcher transitioned stage to ${status}`,
          changedBy: changedBy || "Dispatcher",
        },
      }),
    ];

    if (load.assignedTruckId && (status === "DISPATCHED" || status === "IN_TRANSIT")) {
      txOps.push(
        prisma.truck.update({
          where: { id: load.assignedTruckId },
          data: { status: status === "DISPATCHED" ? "DISPATCHED" : "IN_TRANSIT" },
        })
      );
    } else if (load.assignedTruckId && (status === "DELIVERED" || status === "CANCELLED_TONU")) {
      txOps.push(
        prisma.truck.update({
          where: { id: load.assignedTruckId },
          data: { status: "AVAILABLE" },
        })
      );
    }

    const [updatedLoad] = await prisma.$transaction(txOps);

    await logAuditEvent({
      organizationId: orgId,
      entityType: "LOAD",
      entityId: load.id,
      action: "STATUS_CHANGE",
      details: { from: previousStatus, to: status, reason },
    });

    return NextResponse.json(updatedLoad);
  } catch (error) {
    console.error("Error transitioning load status:", error);
    return NextResponse.json({ error: "Failed to transition load status" }, { status: 500 });
  }
}
