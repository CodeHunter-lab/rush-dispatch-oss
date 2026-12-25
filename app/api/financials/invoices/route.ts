import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";
import { z } from "zod";

const createInvoiceSchema = z.object({
  loadId: z.string().optional().nullable(),
  invoiceNumber: z.string().min(1, "Invoice number is required"),
  customerName: z.string().min(1, "Customer / Brokerage name is required"),
  amount: z.coerce.number().positive("Invoice amount must be positive"),
  issueDate: z.string().min(1, "Issue date is required"),
  dueDate: z.string().min(1, "Due date is required"),
  status: z.string().default("ISSUED"),
  notes: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const invoices = await prisma.invoice.findMany({
      where: { organizationId: orgId },
      include: { load: true, transactions: true },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(invoices);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch invoices" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const body = await req.json();
    const validated = createInvoiceSchema.parse(body);

    const existing = await prisma.invoice.findUnique({
      where: {
        organizationId_invoiceNumber: {
          organizationId: orgId,
          invoiceNumber: validated.invoiceNumber,
        },
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: `Invoice #${validated.invoiceNumber} already exists.` },
        { status: 400 }
      );
    }

    let linkedLoad: { id: string; status: string } | null = null;
    if (validated.loadId) {
      linkedLoad = await prisma.load.findFirst({
        where: { id: validated.loadId, organizationId: orgId },
        select: { id: true, status: true },
      });
      if (!linkedLoad) {
        return NextResponse.json(
          { error: "Linked load not found in your organization." },
          { status: 404 }
        );
      }
    }

    const invoice = await prisma.$transaction(async (tx) => {
      const created = await tx.invoice.create({
        data: {
          organizationId: orgId,
          loadId: validated.loadId || null,
          invoiceNumber: validated.invoiceNumber,
          customerName: validated.customerName,
          amount: validated.amount,
          issueDate: validated.issueDate,
          dueDate: validated.dueDate,
          status: validated.status,
          notes: validated.notes,
        },
        include: { load: true },
      });

      if (linkedLoad) {
        await tx.load.update({
          where: { id: linkedLoad.id },
          data: { status: "INVOICED" },
        });
        await tx.loadStatusHistory.create({
          data: {
            loadId: linkedLoad.id,
            previousStatus: linkedLoad.status,
            newStatus: "INVOICED",
            reason: `Generated Invoice #${validated.invoiceNumber}`,
            changedBy: "Billing",
          },
        });
      }

      return created;
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "INVOICE",
      entityId: invoice.id,
      action: "CREATE",
      details: { invoiceNumber: invoice.invoiceNumber, amount: invoice.amount },
    });

    return NextResponse.json(invoice, { status: 201 });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to create invoice" }, { status: 500 });
  }
}
