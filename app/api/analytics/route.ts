import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { checkFeatureEntitlement } from "@/lib/billing/entitlements";

export const dynamic = "force-dynamic";

const BOOKED_REVENUE_STATUSES = new Set([
  "BOOKED",
  "DISPATCHED",
  "IN_TRANSIT",
  "DELIVERED",
  "INVOICED",
  "PAID",
]);

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);

    const [loads, trucks, invoices, transactions] = await Promise.all([
      prisma.load.findMany({ where: { organizationId: orgId } }),
      prisma.truck.findMany({ where: { organizationId: orgId } }),
      prisma.invoice.findMany({ where: { organizationId: orgId } }),
      prisma.financialTransaction.findMany({ where: { organizationId: orgId } }),
    ]);

    // 1. Status breakdown
    const statusCounts: Record<string, number> = {};
    loads.forEach((l) => {
      statusCounts[l.status] = (statusCounts[l.status] || 0) + 1;
    });

    // 2. Equipment breakdown
    const equipmentCounts: Record<string, number> = {};
    loads.forEach((l) => {
      equipmentCounts[l.equipmentRequired] = (equipmentCounts[l.equipmentRequired] || 0) + 1;
    });

    // 3. Broker volume
    const brokerVolume: Record<string, { count: number; totalRevenue: number }> = {};
    loads.forEach((l) => {
      const broker = l.brokerageCompany || "Unknown Broker";
      if (!brokerVolume[broker]) brokerVolume[broker] = { count: 0, totalRevenue: 0 };
      brokerVolume[broker].count += 1;
      brokerVolume[broker].totalRevenue += l.finalRate || l.offeredRate || 0;
    });

    // 4. Financial totals
    const totalRevenue = transactions
      .filter((t) => t.type === "REVENUE")
      .reduce((sum, t) => sum + t.amount, 0);

    const totalExpenses = transactions
      .filter((t) => t.type === "EXPENSE")
      .reduce((sum, t) => sum + t.amount, 0);

    const netMargin = totalRevenue - totalExpenses;

    // 5. Mileage and average RPM
    const totalLoadedMiles = loads.reduce((sum, l) => sum + (l.loadedMiles || 0), 0);
    const totalBookedRevenue = loads
      .filter((l) => BOOKED_REVENUE_STATUSES.has(l.status))
      .reduce((sum, l) => sum + (l.finalRate || l.offeredRate || 0), 0);

    const averageRpm = totalLoadedMiles > 0 ? totalBookedRevenue / totalLoadedMiles : 0;

    // Phase 9.3: Check advanced analytics entitlement
    const analyticsEntitlement = await checkFeatureEntitlement(orgId, "ADVANCED_ANALYTICS");

    return NextResponse.json({
      isAdvancedAnalyticsUnlocked: analyticsEntitlement.allowed,
      currentPlanId: analyticsEntitlement.planId,
      totalLoads: loads.length,
      totalTrucks: trucks.length,
      totalRevenue,
      totalExpenses,
      netMargin,
      totalLoadedMiles,
      averageRpm: Number(averageRpm.toFixed(2)),
      statusCounts,
      equipmentCounts,
      brokerVolume: Object.entries(brokerVolume).map(([company, data]) => ({
        company,
        ...data,
      })),
    });
  } catch (error) {
    console.error("Error generating analytics:", error);
    return NextResponse.json({ error: "Failed to generate analytics" }, { status: 500 });
  }
}
