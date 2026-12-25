import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";
import { z } from "zod";

const updateInvoiceSchema = z.object({
  status: z.string().optional(),
  paymentDate: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  amount: z.coerce.number().positive().optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const invoice = await prisma.invoice.findFirst({
      where: { id: params.id, organizationId: orgId },
      include: { load: true, transactions: true },
    });

    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    return NextResponse.json(invoice);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch invoice" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const body = await req.json();
    const validated = updateInvoiceSchema.parse(body);

    const existing = await prisma.invoice.findFirst({
      where: { id: params.id, organizationId: orgId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    const newStatus = validated.status ?? existing.status;
    const paymentDate = validated.paymentDate !== undefined
      ? validated.paymentDate
      : newStatus === "PAID" && !existing.paymentDate
      ? new Date().toISOString().split("T")[0]
      : existing.paymentDate;

    const updated = await prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.update({
        where: { id: params.id },
        data: {
          status: newStatus,
          paymentDate,
          notes: validated.notes !== undefined ? (validated.notes || null) : existing.notes,
          amount: validated.amount ?? existing.amount,
        },
        include: { load: true },
      });

      // If invoice moved to PAID and is linked to a load, advance load status to PAID atomically
      if (existing.loadId && newStatus === "PAID") {
        const linkedLoad = await tx.load.findFirst({
          where: { id: existing.loadId, organizationId: orgId },
          select: { id: true, status: true },
        });
        if (linkedLoad) {
          await tx.load.update({
            where: { id: linkedLoad.id },
            data: { status: "PAID" },
          });
          await tx.loadStatusHistory.create({
            data: {
              loadId: linkedLoad.id,
              previousStatus: linkedLoad.status,
              newStatus: "PAID",
              reason: `Invoice #${existing.invoiceNumber} status set to PAID`,
              changedBy: "Billing",
            },
          });
        }
      }

      return inv;
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "INVOICE",
      entityId: updated.id,
      action: "UPDATE",
      details: { status: newStatus, paymentDate },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    console.error("Error updating invoice:", error);
    return NextResponse.json({ error: "Failed to update invoice" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);

    const existing = await prisma.invoice.findFirst({
      where: { id: params.id, organizationId: orgId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    // Unlink or delete child transactions
    await prisma.financialTransaction.updateMany({
      where: { invoiceId: params.id },
      data: { invoiceId: null },
    });

    await prisma.invoice.delete({
      where: { id: params.id },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "INVOICE",
      entityId: params.id,
      action: "DELETE",
      details: { invoiceNumber: existing.invoiceNumber },
    });

    return NextResponse.json({ success: true, message: "Invoice deleted successfully" });
  } catch (error) {
    return NextResponse.json({ error: "Failed to delete invoice" }, { status: 500 });
  }
}
