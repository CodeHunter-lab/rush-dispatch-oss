import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { SUBSCRIPTION_PLANS } from '@/lib/billing/plans';
import { getOrganizationSubscriptionState, getOrganizationStorageUsageMb } from '@/lib/billing/entitlements';
import { getBillingProvider } from '@/lib/billing';

export const dynamic = 'force-dynamic';

/**
 * GET /api/billing
 * Returns current plan, usage counters, available plans, and billing history.
 */
export async function GET(_req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();

    const { subscription, plan, entitlements } = await getOrganizationSubscriptionState(orgId);

    // Current usage metrics
    const periodKey = new Date().toISOString().slice(0, 7); // YYYY-MM

    const [
      seatCount,
      truckCount,
      driverCount,
      activeLoadCount,
      emailCount,
      telematicsCount,
      storageMb,
      aiCounter,
      invoices,
    ] = await Promise.all([
      prisma.membership.count({ where: { organizationId: orgId } }),
      prisma.truck.count({ where: { organizationId: orgId } }),
      prisma.driver.count({ where: { organizationId: orgId } }),
      prisma.load.count({
        where: {
          organizationId: orgId,
          status: { in: ['ASSIGNED', 'IN_TRANSIT', 'DISPATCHED', 'UNDER_REVIEW'] },
        },
      }),
      prisma.emailAccount.count({ where: { organizationId: orgId, status: 'CONNECTED' } }),
      prisma.telematicsConnection.count({ where: { organizationId: orgId, status: 'ACTIVE' } }),
      getOrganizationStorageUsageMb(orgId),
      prisma.usageCounter.findUnique({
        where: {
          organizationId_metricKey_periodKey: {
            organizationId: orgId,
            metricKey: 'AI_REQUESTS',
            periodKey,
          },
        },
      }),
      prisma.billingInvoice.findMany({
        where: { organizationId: orgId },
        orderBy: { periodStart: 'desc' },
        take: 12,
      }),
    ]);

    const provider = getBillingProvider();

    return NextResponse.json({
      currentPlan: {
        id: plan.id,
        name: plan.name,
        description: plan.description,
        tierLevel: plan.tierLevel,
        status: subscription.status,
        provider: subscription.provider,
        currentPeriodStart: subscription.currentPeriodStart,
        currentPeriodEnd: subscription.currentPeriodEnd,
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        canceledAt: subscription.canceledAt,
        trialEnd: subscription.trialEnd,
        entitlements,
      },
      usage: {
        seats: { current: seatCount, limit: entitlements.maxSeats },
        trucks: { current: truckCount, limit: entitlements.maxTrucks },
        drivers: { current: driverCount, limit: entitlements.maxDrivers },
        activeLoads: { current: activeLoadCount, limit: entitlements.maxActiveLoads },
        aiRequests: { current: aiCounter?.counterValue || 0, limit: entitlements.maxAiRequestsPerMonth },
        storageMb: { current: storageMb, limit: entitlements.maxStorageMb },
        emailAccounts: { current: emailCount, limit: entitlements.maxEmailAccounts },
        telematicsConnections: { current: telematicsCount, limit: entitlements.maxTelematicsConnections },
      },
      availablePlans: Object.values(SUBSCRIPTION_PLANS).map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        tierLevel: p.tierLevel,
        monthlyPriceCents: p.monthlyPriceCents,
        annualPriceCents: p.annualPriceCents,
        currency: p.currency,
        featuresList: p.featuresList,
        isCurrent: p.id === plan.id,
      })),
      invoices: invoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        amountDueCents: inv.amountDueCents,
        amountPaidCents: inv.amountPaidCents,
        currency: inv.currency,
        status: inv.status,
        periodStart: inv.periodStart,
        periodEnd: inv.periodEnd,
        paidAt: inv.paidAt,
        hostedInvoiceUrl: inv.hostedInvoiceUrl,
      })),
      providerName: provider.providerName,
      isSimulated: provider.providerName === 'MOCK',
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to retrieve billing dashboard data' },
      { status: 500 }
    );
  }
}
