import { prisma } from '../prisma';
import { SUBSCRIPTION_PLANS, SubscriptionTierId, PlanEntitlements } from './plans';
import { ensureOrganizationSubscription } from './provisioning';

export type MeteredMetricKey =
  | 'AI_REQUESTS'
  | 'DOCUMENT_STORAGE_BYTES'
  | 'EMAIL_MESSAGES_SENT'
  | 'DISPATCH_SMS';

export interface FeatureAccessResult {
  allowed: boolean;
  reason?: string;
  currentCount?: number;
  limit?: number;
  planId: string;
}

/**
 * Gets the current effective active plan and entitlements for an organization.
 */
export async function getOrganizationSubscriptionState(organizationId: string) {
  const { subscription } = await ensureOrganizationSubscription(organizationId);
  const plan = SUBSCRIPTION_PLANS[subscription.planId.toUpperCase() as SubscriptionTierId] || SUBSCRIPTION_PLANS.FREE;

  return {
    subscription,
    plan,
    entitlements: plan.entitlements,
  };
}

/**
 * Checks if an organization is entitled to create a new resource or access a premium feature.
 */
export async function checkFeatureEntitlement(
  organizationId: string,
  feature:
    | 'SEAT'
    | 'TRUCK'
    | 'DRIVER'
    | 'LOAD'
    | 'AI_REQUEST'
    | 'DOCUMENT_STORAGE'
    | 'EMAIL_ACCOUNT'
    | 'TELEMATICS_CONNECTION'
    | 'ADVANCED_ANALYTICS'
): Promise<FeatureAccessResult> {
  const { plan, entitlements } = await getOrganizationSubscriptionState(organizationId);

  switch (feature) {
    case 'SEAT': {
      const currentCount = await prisma.membership.count({ where: { organizationId } });
      const limit = entitlements.maxSeats;
      const allowed = currentCount < limit;
      return {
        allowed,
        currentCount,
        limit,
        planId: plan.id,
        reason: allowed ? undefined : `Seat limit reached for ${plan.name} (${currentCount}/${limit}). Upgrade required.`,
      };
    }
    case 'TRUCK': {
      const currentCount = await prisma.truck.count({ where: { organizationId } });
      const limit = entitlements.maxTrucks;
      const allowed = currentCount < limit;
      return {
        allowed,
        currentCount,
        limit,
        planId: plan.id,
        reason: allowed ? undefined : `Truck limit reached for ${plan.name} (${currentCount}/${limit}). Upgrade required.`,
      };
    }
    case 'DRIVER': {
      const currentCount = await prisma.driver.count({ where: { organizationId } });
      const limit = entitlements.maxDrivers;
      const allowed = currentCount < limit;
      return {
        allowed,
        currentCount,
        limit,
        planId: plan.id,
        reason: allowed ? undefined : `Driver limit reached for ${plan.name} (${currentCount}/${limit}). Upgrade required.`,
      };
    }
    case 'LOAD': {
      const currentCount = await prisma.load.count({
        where: {
          organizationId,
          status: { in: ['ASSIGNED', 'IN_TRANSIT', 'DISPATCHED', 'UNDER_REVIEW'] },
        },
      });
      const limit = entitlements.maxActiveLoads;
      const allowed = currentCount < limit;
      return {
        allowed,
        currentCount,
        limit,
        planId: plan.id,
        reason: allowed ? undefined : `Active load limit reached for ${plan.name} (${currentCount}/${limit}). Upgrade required.`,
      };
    }
    case 'EMAIL_ACCOUNT': {
      const currentCount = await prisma.emailAccount.count({ where: { organizationId, status: 'CONNECTED' } });
      const limit = entitlements.maxEmailAccounts;
      const allowed = currentCount < limit;
      return {
        allowed,
        currentCount,
        limit,
        planId: plan.id,
        reason: allowed ? undefined : `Broker email connections limit reached for ${plan.name} (${currentCount}/${limit}). Upgrade required.`,
      };
    }
    case 'TELEMATICS_CONNECTION': {
      const currentCount = await prisma.telematicsConnection.count({ where: { organizationId, status: 'ACTIVE' } });
      const limit = entitlements.maxTelematicsConnections;
      const allowed = currentCount < limit;
      return {
        allowed,
        currentCount,
        limit,
        planId: plan.id,
        reason: allowed ? undefined : `Telematics connection limit reached for ${plan.name} (${currentCount}/${limit}). Upgrade required.`,
      };
    }
    case 'ADVANCED_ANALYTICS': {
      const allowed = entitlements.hasAdvancedAnalytics;
      return {
        allowed,
        planId: plan.id,
        reason: allowed ? undefined : `Advanced analytics requires Professional or Enterprise tier. Current: ${plan.name}.`,
      };
    }
    case 'AI_REQUEST': {
      const periodKey = new Date().toISOString().slice(0, 7); // YYYY-MM
      const counter = await prisma.usageCounter.findUnique({
        where: {
          organizationId_metricKey_periodKey: {
            organizationId,
            metricKey: 'AI_REQUESTS',
            periodKey,
          },
        },
      });
      const currentCount = counter?.counterValue || 0;
      const limit = entitlements.maxAiRequestsPerMonth;
      const allowed = currentCount < limit;
      return {
        allowed,
        currentCount,
        limit,
        planId: plan.id,
        reason: allowed ? undefined : `Monthly AI Copilot quota exceeded (${currentCount}/${limit}). Upgrade required.`,
      };
    }
    case 'DOCUMENT_STORAGE': {
      const currentMb = await getOrganizationStorageUsageMb(organizationId);
      const limit = entitlements.maxStorageMb;
      const allowed = currentMb < limit;
      return {
        allowed,
        currentCount: currentMb,
        limit,
        planId: plan.id,
        reason: allowed ? undefined : `Storage limit reached for ${plan.name} (${currentMb}MB / ${limit}MB). Upgrade required.`,
      };
    }
    default:
      return { allowed: true, planId: plan.id };
  }
}

/**
 * Increment metered usage atomically.
 */
export async function incrementUsageCounter(
  organizationId: string,
  metricKey: MeteredMetricKey,
  incrementBy = 1
): Promise<number> {
  const periodKey = new Date().toISOString().slice(0, 7); // YYYY-MM

  const updated = await prisma.usageCounter.upsert({
    where: {
      organizationId_metricKey_periodKey: {
        organizationId,
        metricKey,
        periodKey,
      },
    },
    create: {
      organizationId,
      metricKey,
      periodKey,
      counterValue: incrementBy,
      lastIncrementAt: new Date(),
    },
    update: {
      counterValue: { increment: incrementBy },
      lastIncrementAt: new Date(),
    },
  });

  return updated.counterValue;
}

/**
 * Calculate total document storage used by an organization in MB.
 */
export async function getOrganizationStorageUsageMb(organizationId: string): Promise<number> {
  const docs = await prisma.document.findMany({
    where: { organizationId },
    select: { fileSize: true },
  });

  const totalBytes = docs.reduce((acc, d) => acc + (d.fileSize || 0), 0);
  return Math.round((totalBytes / (1024 * 1024)) * 10) / 10;
}
