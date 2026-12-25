import { prisma } from '../prisma';
import { SUBSCRIPTION_PLANS, DEFAULT_DEV_PLAN, SubscriptionTierId } from './plans';

/**
 * Ensures that an organization has a BillingCustomer and an active Subscription record.
 * If none exists, creates a deterministic default subscription (defaulting to grandfathered PROFESSIONAL
 * in development so existing features are not locked out).
 */
export async function ensureOrganizationSubscription(organizationId: string) {
  // 1. Check or create BillingCustomer
  let customer = await prisma.billingCustomer.findUnique({
    where: { organizationId },
  });

  if (!customer) {
    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
    });

    customer = await prisma.billingCustomer.create({
      data: {
        organizationId,
        provider: 'MOCK',
        providerCustomerId: `mock-cust-${organizationId}`,
        billingEmail: org?.email || 'billing@example.com',
        billingName: org?.name || 'Authorized Carrier',
        currency: 'USD',
      },
    });
  }

  // 2. Check for active subscription
  let sub = await prisma.subscription.findFirst({
    where: {
      organizationId,
      status: { in: ['ACTIVE', 'TRIALING', 'FREE'] },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!sub) {
    const planConfig = SUBSCRIPTION_PLANS[DEFAULT_DEV_PLAN];
    const now = new Date();
    const oneMonthAhead = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    sub = await prisma.subscription.create({
      data: {
        organizationId,
        planId: planConfig.id,
        status: 'ACTIVE',
        provider: 'MOCK',
        providerSubscriptionId: `mock-sub-${organizationId}-${Date.now()}`,
        currentPeriodStart: now,
        currentPeriodEnd: oneMonthAhead,
        cancelAtPeriodEnd: false,
        metadataJson: JSON.stringify({
          policy: 'GRANDFATHERED_DEV_ORG',
          grantedAt: now.toISOString(),
        }),
      },
    });

    // Create initial subscription event
    await prisma.subscriptionEvent.create({
      data: {
        subscriptionId: sub.id,
        eventType: 'CREATED',
        toPlanId: planConfig.id,
        reason: 'Initial development organization auto-provisioning',
      },
    });
  }

  return { customer, subscription: sub };
}

/**
 * Seed or update all SubscriptionPlan records in the database to align with plans.ts definitions
 */
export async function syncSubscriptionPlansInDatabase() {
  for (const plan of Object.values(SUBSCRIPTION_PLANS)) {
    await prisma.subscriptionPlan.upsert({
      where: { id: plan.id },
      create: {
        id: plan.id,
        name: plan.name,
        description: plan.description,
        tierLevel: plan.tierLevel,
        monthlyPriceCents: plan.monthlyPriceCents,
        annualPriceCents: plan.annualPriceCents,
        currency: plan.currency,
        maxSeats: plan.entitlements.maxSeats,
        maxTrucks: plan.entitlements.maxTrucks,
        maxDrivers: plan.entitlements.maxDrivers,
        maxActiveLoads: plan.entitlements.maxActiveLoads,
        maxAiRequestsPerMonth: plan.entitlements.maxAiRequestsPerMonth,
        maxStorageMb: plan.entitlements.maxStorageMb,
        maxEmailAccounts: plan.entitlements.maxEmailAccounts,
        maxTelematicsConnections: plan.entitlements.maxTelematicsConnections,
        retentionDays: plan.entitlements.retentionDays,
        hasAdvancedAnalytics: plan.entitlements.hasAdvancedAnalytics,
        hasCustomIntegrations: plan.entitlements.hasCustomIntegrations,
        isActive: true,
      },
      update: {
        name: plan.name,
        description: plan.description,
        tierLevel: plan.tierLevel,
        monthlyPriceCents: plan.monthlyPriceCents,
        annualPriceCents: plan.annualPriceCents,
        maxSeats: plan.entitlements.maxSeats,
        maxTrucks: plan.entitlements.maxTrucks,
        maxDrivers: plan.entitlements.maxDrivers,
        maxActiveLoads: plan.entitlements.maxActiveLoads,
        maxAiRequestsPerMonth: plan.entitlements.maxAiRequestsPerMonth,
        maxStorageMb: plan.entitlements.maxStorageMb,
        maxEmailAccounts: plan.entitlements.maxEmailAccounts,
        maxTelematicsConnections: plan.entitlements.maxTelematicsConnections,
        retentionDays: plan.entitlements.retentionDays,
        hasAdvancedAnalytics: plan.entitlements.hasAdvancedAnalytics,
        hasCustomIntegrations: plan.entitlements.hasCustomIntegrations,
      },
    });
  }
}
