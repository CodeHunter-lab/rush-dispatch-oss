import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const orgId = await getAuthorizedOrgId();

    const [trucks, loads, tasks, invoices, transactions] = await Promise.all([
      prisma.truck.findMany({ where: { organizationId: orgId } }),
      prisma.load.findMany({ where: { organizationId: orgId } }),
      prisma.task.findMany({ where: { organizationId: orgId } }),
      prisma.invoice.findMany({ where: { organizationId: orgId } }),
      prisma.financialTransaction.findMany({ where: { organizationId: orgId } }),
    ]);

    const totalTrucks = trucks.length;
    const availableTrucks = trucks.filter((t) => t.status === "AVAILABLE").length;
    const dispatchedTrucks = trucks.filter(
      (t) => t.status === "DISPATCHED" || t.status === "IN_TRANSIT"
    ).length;
    const maintenanceTrucks = trucks.filter((t) => t.status === "UNDER_MAINTENANCE").length;

    const newLoads = loads.filter((l) => l.status === "NEW_UNPROCESSED").length;
    const loadsUnderReview = loads.filter((l) => l.status === "UNDER_REVIEW").length;
    const loadsNeedsVerification = loads.filter(
      (l) => l.rateProvenance === "NEEDS_VERIFICATION" || l.loadedMilesProvenance === "NEEDS_VERIFICATION"
    ).length;
    const matchedLoads = loads.filter((l) => l.status === "MATCHED").length;
    const bookedLoads = loads.filter((l) => l.status === "BOOKED").length;
    const inTransitLoads = loads.filter(
      (l) => l.status === "DISPATCHED" || l.status === "IN_TRANSIT" || l.status === "AT_PICKUP"
    ).length;
    const deliveredLoads = loads.filter((l) => l.status === "DELIVERED").length;

    const unpaidInvoices = invoices.filter((i) => i.status !== "PAID" && i.status !== "VOID");
    const unpaidInvoicesCount = unpaidInvoices.length;
    const unpaidInvoicesTotal = unpaidInvoices.reduce((sum, i) => sum + i.amount, 0);

    const recordedRevenue = transactions
      .filter((t) => t.type === "REVENUE")
      .reduce((sum, t) => sum + t.amount, 0);

    const recordedExpenses = transactions
      .filter((t) => t.type === "EXPENSE")
      .reduce((sum, t) => sum + t.amount, 0);

    // Calculate estimated margin across active / booked loads based on configured fuel & mileage
    const estimatedMarginTotal = loads.reduce((sum, l) => {
      const rate = l.finalRate || l.offeredRate || 0;
      if (rate <= 0) return sum;
      const miles = l.loadedMiles > 0 ? l.loadedMiles : 0;
      // Est operating cost: fuel ~$0.65/mi, driver ~$0.65/mi, maint ~$0.20/mi => ~$1.50/mi
      const estTripCost = miles * 1.50;
      return sum + Math.max(0, rate - estTripCost);
    }, 0);

    const overdueTasksCount = tasks.filter(
      (t) => t.status !== "COMPLETED" && new Date(t.dueAt) < new Date()
    ).length;

    return NextResponse.json({
      totalTrucks,
      availableTrucks,
      dispatchedTrucks,
      maintenanceTrucks,
      newLoads,
      loadsUnderReview,
      loadsNeedsVerification,
      matchedLoads,
      bookedLoads,
      inTransitLoads,
      deliveredLoads,
      unpaidInvoicesCount,
      unpaidInvoicesTotal,
      recordedRevenue,
      recordedExpenses,
      estimatedMarginTotal,
      overdueTasksCount,
    });
  } catch (error) {
    console.error("Error fetching metrics:", error);
    return NextResponse.json(
      { error: "Failed to calculate operational metrics" },
      { status: 500 }
    );
  }
}
