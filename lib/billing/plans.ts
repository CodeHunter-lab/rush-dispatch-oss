/**
 * Phase 9 — SaaS Subscription Plans & Entitlements Definition
 * Centralized subscription tiers, limits, and provisional pricing constants.
 * Note: Prices are provisional development placeholders, not finalized commercial offers.
 */

export type SubscriptionTierId = 'FREE' | 'STARTER' | 'PROFESSIONAL' | 'ENTERPRISE';

export type SubscriptionStatus =
  | 'FREE'
  | 'TRIALING'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'UNPAID'
  | 'CANCELED'
  | 'INCOMPLETE'
  | 'PAUSED';

export interface PlanEntitlements {
  maxSeats: number;
  maxTrucks: number;
  maxDrivers: number;
  maxActiveLoads: number;
  maxAiRequestsPerMonth: number;
  maxStorageMb: number;
  maxEmailAccounts: number;
  maxTelematicsConnections: number;
  retentionDays: number;
  hasAdvancedAnalytics: boolean;
  hasCustomIntegrations: boolean;
  hasPrioritySupport: boolean;
}

export interface SubscriptionPlanConfig {
  id: SubscriptionTierId;
  name: string;
  description: string;
  tierLevel: number;
  monthlyPriceCents: number; // Placeholder cents
  annualPriceCents: number;
  currency: string;
  entitlements: PlanEntitlements;
  featuresList: string[];
  stripeMonthlyPriceId?: string;
  stripeAnnualPriceId?: string;
}

export const SUBSCRIPTION_PLANS: Record<SubscriptionTierId, SubscriptionPlanConfig> = {
  FREE: {
    id: 'FREE',
    name: 'Free Community',
    description: 'Basic dispatch toolkit for single owner-operators evaluating Rush Dispatch.',
    tierLevel: 0,
    monthlyPriceCents: 0,
    annualPriceCents: 0,
    currency: 'USD',
    entitlements: {
      maxSeats: 1,
      maxTrucks: 2,
      maxDrivers: 2,
      maxActiveLoads: 5,
      maxAiRequestsPerMonth: 50,
      maxStorageMb: 100,
      maxEmailAccounts: 0,
      maxTelematicsConnections: 0,
      retentionDays: 30,
      hasAdvancedAnalytics: false,
      hasCustomIntegrations: false,
      hasPrioritySupport: false,
    },
    featuresList: [
      '1 Dispatcher seat',
      'Up to 2 power units & drivers',
      '5 active loads at any time',
      '50 AI Copilot requests / month',
      '100 MB secure document storage',
      '30-day activity retention',
      'Standard community support',
    ],
  },
  STARTER: {
    id: 'STARTER',
    name: 'Starter Fleet',
    description: 'Essential workflow tools for growing independent dispatchers and micro-fleets.',
    tierLevel: 1,
    monthlyPriceCents: 9900, // $99/mo placeholder
    annualPriceCents: 99000, // $990/yr placeholder
    currency: 'USD',
    entitlements: {
      maxSeats: 3,
      maxTrucks: 5,
      maxDrivers: 5,
      maxActiveLoads: 20,
      maxAiRequestsPerMonth: 250,
      maxStorageMb: 1000, // 1 GB
      maxEmailAccounts: 1,
      maxTelematicsConnections: 1,
      retentionDays: 90,
      hasAdvancedAnalytics: false,
      hasCustomIntegrations: false,
      hasPrioritySupport: false,
    },
    featuresList: [
      '3 Dispatcher seats',
      'Up to 5 power units & drivers',
      '20 active loads',
      '250 AI Copilot requests / month',
      '1 GB document storage',
      '1 Connected broker inbox',
      '1 Telematics / ELD connection',
      '90-day activity retention',
    ],
  },
  PROFESSIONAL: {
    id: 'PROFESSIONAL',
    name: 'Professional Dispatch',
    description: 'High-velocity fleet dispatching with full telematics, broker email, and AI negotiation.',
    tierLevel: 2,
    monthlyPriceCents: 24900, // $249/mo placeholder
    annualPriceCents: 249000,
    currency: 'USD',
    entitlements: {
      maxSeats: 10,
      maxTrucks: 25,
      maxDrivers: 25,
      maxActiveLoads: 100,
      maxAiRequestsPerMonth: 1000,
      maxStorageMb: 10000, // 10 GB
      maxEmailAccounts: 5,
      maxTelematicsConnections: 5,
      retentionDays: 365,
      hasAdvancedAnalytics: true,
      hasCustomIntegrations: false,
      hasPrioritySupport: true,
    },
    featuresList: [
      '10 Dispatcher seats',
      'Up to 25 power units & drivers',
      '100 active loads',
      '1,000 AI Copilot requests / month',
      '10 GB document storage',
      '5 Connected broker inboxes',
      '5 Telematics / ELD connections',
      'Full US Vector Map tracking',
      'Advanced load profitability analytics',
      '1-year historical data retention',
      'Priority email & ticket support',
    ],
  },
  ENTERPRISE: {
    id: 'ENTERPRISE',
    name: 'Enterprise Carrier',
    description: 'Uncapped scale, custom telematics integrations, and dedicated account management.',
    tierLevel: 3,
    monthlyPriceCents: 69900, // $699/mo placeholder
    annualPriceCents: 699000,
    currency: 'USD',
    entitlements: {
      maxSeats: 999,
      maxTrucks: 999,
      maxDrivers: 999,
      maxActiveLoads: 9999,
      maxAiRequestsPerMonth: 10000,
      maxStorageMb: 100000, // 100 GB
      maxEmailAccounts: 999,
      maxTelematicsConnections: 999,
      retentionDays: 3650, // 10 years
      hasAdvancedAnalytics: true,
      hasCustomIntegrations: true,
      hasPrioritySupport: true,
    },
    featuresList: [
      'Unlimited dispatcher seats',
      'Unlimited power units & drivers',
      'Unlimited active loads',
      '10,000 AI Copilot requests / month',
      '100 GB document storage',
      'Unlimited broker inboxes & telematics',
      'Multi-timezone operations hub',
      'Custom API webhooks & integrations',
      '10-year historical archive',
      'Dedicated technical account manager',
    ],
  },
};

/**
 * Grandfathering / Development Policy:
 * Existing development organizations are granted grandfathered ENTERPRISE tier
 * to ensure that all existing fleet, loads, telematics, and email features remain
 * 100% accessible during local testing and development.
 */
export const DEFAULT_DEV_PLAN: SubscriptionTierId = 'ENTERPRISE';

export function getPlanConfig(planId: string): SubscriptionPlanConfig {
  const normalized = planId.toUpperCase() as SubscriptionTierId;
  return SUBSCRIPTION_PLANS[normalized] || SUBSCRIPTION_PLANS.FREE;
}
