import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export interface OperationalNotification {
  id: string;
  title: string;
  message: string;
  severity: "info" | "warning" | "urgent";
  href: string;
  createdAt: string;
}

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);

    const [openTasks, unpaidInvoices, reviewLoads, alerts] = await Promise.all([
      prisma.task.findMany({
        where: { organizationId: orgId, status: { notIn: ["COMPLETED", "CANCELLED"] } },
        orderBy: { dueAt: "asc" },
        take: 5,
      }),
      prisma.invoice.findMany({
        where: { organizationId: orgId, status: { notIn: ["PAID", "CANCELLED"] } },
        orderBy: { dueDate: "asc" },
        take: 5,
      }),
      prisma.load.findMany({
        where: { organizationId: orgId, status: "UNDER_REVIEW" },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      prisma.telematicsAlert.findMany({
        where: { organizationId: orgId, status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);

    const notifications: OperationalNotification[] = [];

    alerts.forEach((a) => {
      notifications.push({
        id: `alert-${a.id}`,
        title: `Telematics Alert: ${a.alertType}`,
        message: a.message,
        severity: a.severity === "CRITICAL" ? "urgent" : "warning",
        href: "/tracking",
        createdAt: a.createdAt.toISOString(),
      });
    });

    openTasks.forEach((t) => {
      const isOverdue = t.dueAt < now;
      notifications.push({
        id: `task-${t.id}`,
        title: isOverdue ? `Overdue Task: ${t.title}` : `Task Due: ${t.title}`,
        message: `Priority: ${t.priority} • Due ${t.dueAt.toLocaleDateString()}`,
        severity: isOverdue || t.priority === "URGENT" ? "urgent" : "warning",
        href: "/tasks",
        createdAt: t.dueAt.toISOString(),
      });
    });

    unpaidInvoices.forEach((inv) => {
      const isOverdue = inv.dueDate < todayIso;
      notifications.push({
        id: `inv-${inv.id}`,
        title: isOverdue
          ? `Overdue Invoice #${inv.invoiceNumber}`
          : `Unpaid Invoice #${inv.invoiceNumber}`,
        message: `${inv.customerName} • $${inv.amount.toLocaleString()} (Due ${inv.dueDate})`,
        severity: isOverdue ? "urgent" : "info",
        href: "/financials",
        createdAt: inv.createdAt.toISOString(),
      });
    });

    reviewLoads.forEach((l) => {
      notifications.push({
        id: `load-${l.id}`,
        title: `Load ${l.refNumber} Awaiting Assignment`,
        message: `${l.originCity}, ${l.originState} → ${l.destinationCity}, ${l.destinationState}`,
        severity: "info",
        href: "/matching",
        createdAt: l.createdAt.toISOString(),
      });
    });

    return NextResponse.json({
      count: notifications.length,
      notifications: notifications.slice(0, 15),
    });
  } catch (error: any) {
    if (error?.message?.includes("Unauthorized")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load notifications" }, { status: 500 });
  }
}
