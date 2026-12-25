import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";
import { z } from "zod";

const createTransactionSchema = z.object({
  loadId: z.string().optional().nullable(),
  invoiceId: z.string().optional().nullable(),
  type: z.enum(["REVENUE", "EXPENSE"]),
  category: z.string().min(1, "Category is required"), // FREIGHT_PAYMENT, FUEL, DRIVER_PAY, TOLLS, MAINTENANCE, ACCESSORIAL
  amount: z.coerce.number().positive("Amount must be positive"),
  description: z.string().min(1, "Description is required"),
  transactionDate: z.string().min(1, "Date is required"),
});

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const transactions = await prisma.financialTransaction.findMany({
      where: { organizationId: orgId },
      include: { load: true, invoice: true },
      orderBy: { transactionDate: "desc" },
    });
    return NextResponse.json(transactions);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch transactions" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const body = await req.json();
    const validated = createTransactionSchema.parse(body);

    const transaction = await prisma.financialTransaction.create({
      data: {
        organizationId: orgId,
        loadId: validated.loadId || null,
        invoiceId: validated.invoiceId || null,
        type: validated.type,
        category: validated.category,
        amount: validated.amount,
        description: validated.description,
        transactionDate: validated.transactionDate,
      },
    });

    // If an invoice is fully paid by this revenue transaction, update invoice status
    if (validated.invoiceId && validated.type === "REVENUE") {
      const allInvoicePayments = await prisma.financialTransaction.aggregate({
        where: { invoiceId: validated.invoiceId, type: "REVENUE" },
        _sum: { amount: true },
      });

      const invoice = await prisma.invoice.findUnique({
        where: { id: validated.invoiceId },
      });

      if (invoice && (allInvoicePayments._sum.amount || 0) >= invoice.amount) {
        await prisma.invoice.update({
          where: { id: validated.invoiceId },
          data: { status: "PAID", paymentDate: validated.transactionDate },
        });

        if (invoice.loadId) {
          await prisma.load.update({
            where: { id: invoice.loadId },
            data: { status: "PAID" },
          });
          await prisma.loadStatusHistory.create({
            data: {
              loadId: invoice.loadId,
              newStatus: "PAID",
              reason: `Invoice #${invoice.invoiceNumber} paid in full`,
              changedBy: "Billing",
            },
          });
        }
      }
    }

    await logAuditEvent({
      organizationId: orgId,
      entityType: "TRANSACTION",
      entityId: transaction.id,
      action: "CREATE",
      details: { type: transaction.type, amount: transaction.amount, category: transaction.category },
    });

    return NextResponse.json(transaction, { status: 201 });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to record transaction" }, { status: 500 });
  }
}
