import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { prisma } from '../lib/prisma';
import { SUBSCRIPTION_PLANS, getPlanConfig } from '../lib/billing/plans';
import { ensureOrganizationSubscription, syncSubscriptionPlansInDatabase } from '../lib/billing/provisioning';
import { getBillingProvider } from '../lib/billing';
import { MockBillingProvider } from '../lib/billing/providers/mock';
import { StripeBillingProvider } from '../lib/billing/providers/stripe';
import {
  checkFeatureEntitlement,
  incrementUsageCounter,
  getOrganizationSubscriptionState,
} from '../lib/billing/entitlements';
import { POST as handleWebhook } from '../app/api/billing/webhook/route';
import { POST as handleCheckout } from '../app/api/billing/checkout/route';
import { GET as handleBillingGet } from '../app/api/billing/route';
import { NextRequest } from 'next/server';
import crypto from 'crypto';

describe('Phase 9 — SaaS Billing, Subscription Plans, Feature Entitlements & Payment Infrastructure', () => {
  let testOrgId: string;
  let foreignOrgId: string;

  beforeAll(async () => {
    // 1. Sync subscription plan definitions to SQLite DB
    await syncSubscriptionPlansInDatabase();

    // 2. Create distinct test organizations
    const orgA = await prisma.organization.create({
      data: {
        name: 'Phase 9 Logistics Alpha',
        slug: `phase9-alpha-${Date.now()}`,
        email: 'billing-alpha@example.com',
      },
    });
    testOrgId = orgA.id;

    const orgB = await prisma.organization.create({
      data: {
        name: 'Phase 9 Logistics Foreign',
        slug: `phase9-foreign-${Date.now()}`,
        email: 'billing-foreign@example.com',
      },
    });
    foreignOrgId = orgB.id;
  });

  afterAll(async () => {
    // Clean up test organizations
    await prisma.billingAuditEvent.deleteMany({ where: { organizationId: { in: [testOrgId, foreignOrgId] } } });
    await prisma.billingWebhookEvent.deleteMany({});
    await prisma.billingInvoice.deleteMany({ where: { organizationId: { in: [testOrgId, foreignOrgId] } } });
    await prisma.usageCounter.deleteMany({ where: { organizationId: { in: [testOrgId, foreignOrgId] } } });
    await prisma.subscriptionEvent.deleteMany({});
    await prisma.subscription.deleteMany({ where: { organizationId: { in: [testOrgId, foreignOrgId] } } });
    await prisma.billingCustomer.deleteMany({ where: { organizationId: { in: [testOrgId, foreignOrgId] } } });
    await prisma.organization.deleteMany({ where: { id: { in: [testOrgId, foreignOrgId] } } });
  });

  // ==========================================
  // 9.1: Plan Configuration & Entitlement Definitions
  // ==========================================
  describe('9.1: Subscription Architecture & Configurable Plans', () => {
    it('should have 4 predefined subscription tiers with deterministic limits', () => {
      const tiers = ['FREE', 'STARTER', 'PROFESSIONAL', 'ENTERPRISE'];
      for (const tier of tiers) {
        const plan = getPlanConfig(tier);
        expect(plan).toBeDefined();
        expect(plan.id).toBe(tier);
        expect(plan.entitlements.maxTrucks).toBeGreaterThan(0);
        expect(plan.entitlements.maxActiveLoads).toBeGreaterThan(0);
        expect(plan.featuresList.length).toBeGreaterThan(0);
      }
    });

    it('should provision grandfathered development subscription for existing organizations', async () => {
      const { subscription, customer } = await ensureOrganizationSubscription(testOrgId);
      expect(customer).toBeDefined();
      expect(customer.organizationId).toBe(testOrgId);
      expect(subscription).toBeDefined();
      expect(subscription.planId).toBe('ENTERPRISE');
      expect(subscription.status).toBe('ACTIVE');
      expect(subscription.provider).toBe('MOCK');
    });

    it('should not lock out existing development organizations', async () => {
      const state = await getOrganizationSubscriptionState(testOrgId);
      expect(state.plan.id).toBe('ENTERPRISE');
      expect(state.entitlements.maxTrucks).toBe(999);
      expect(state.entitlements.hasAdvancedAnalytics).toBe(true);
    });
  });

  // ==========================================
  // 9.2: Payment Provider Architecture
  // ==========================================
  describe('9.2: Payment Provider Architecture & Security', () => {
    it('should default to MockBillingProvider when Stripe is unconfigured', () => {
      const provider = getBillingProvider();
      expect(provider).toBeDefined();
      expect(provider.providerName).toBe('MOCK');
    });

    it('should fail-safe in StripeBillingProvider when secret key is absent', async () => {
      const stripe = new StripeBillingProvider();
      expect(stripe.isConfigured()).toBe(false);

      await expect(
        stripe.createCheckoutSession({
          organizationId: testOrgId,
          userId: 'usr-1',
          planId: 'STARTER',
          billingInterval: 'monthly',
          successUrl: 'http://localhost/success',
          cancelUrl: 'http://localhost/cancel',
        })
      ).rejects.toThrow('Stripe checkout unavailable');
    });

    it('should execute simulated upgrade session in MockBillingProvider with SIMULATED provenance', async () => {
      const mock = new MockBillingProvider();
      const res = await mock.createCheckoutSession({
        organizationId: testOrgId,
        userId: 'usr-1',
        planId: 'ENTERPRISE',
        billingInterval: 'monthly',
        successUrl: 'http://localhost/settings/billing?success=true',
        cancelUrl: 'http://localhost/settings/billing?canceled=true',
      });

      expect(res.provider).toBe('MOCK');
      expect(res.isSimulated).toBe(true);
      expect(res.url).toContain('mock_simulated=true');

      // Verify organization subscription transitioned to ENTERPRISE
      const updatedSub = await prisma.subscription.findFirst({
        where: { organizationId: testOrgId },
        orderBy: { createdAt: 'desc' },
      });
      expect(updatedSub?.planId).toBe('ENTERPRISE');

      // Verify a mock billing invoice was generated
      const invoices = await prisma.billingInvoice.findMany({
        where: { organizationId: testOrgId },
      });
      expect(invoices.length).toBeGreaterThan(0);
      expect(invoices[0].status).toBe('PAID');
    });
  });

  // ==========================================
  // 9.3: Feature Entitlements & Metering
  // ==========================================
  describe('9.3: Feature Entitlements & Usage Enforcement', () => {
    beforeAll(async () => {
      // Downgrade test org to FREE tier (limit 2 trucks, 2 drivers, 5 active loads) for boundary testing
      await prisma.subscription.updateMany({
        where: { organizationId: testOrgId },
        data: { planId: 'FREE' },
      });
    });

    it('should allow truck creation within FREE tier limits', async () => {
      const check1 = await checkFeatureEntitlement(testOrgId, 'TRUCK');
      expect(check1.allowed).toBe(true);
      expect(check1.limit).toBe(2);
    });

    it('should strictly block truck creation when limit is reached', async () => {
      // Create 2 trucks to fill capacity
      await prisma.truck.create({
        data: {
          organizationId: testOrgId,
          unitNumber: 'T-P9-01',
          name: 'Unit 901',
          truckType: 'Semi Sleeper',
          equipmentType: 'DRY_VAN',
          trailerType: '53ft Standard Trailer',
          payloadCapacityLbs: 45000,
          currentLocationCity: 'Chicago',
          currentLocationState: 'IL',
          homeBaseCity: 'Chicago',
          homeBaseState: 'IL',
          status: 'AVAILABLE',
        },
      });
      await prisma.truck.create({
        data: {
          organizationId: testOrgId,
          unitNumber: 'T-P9-02',
          name: 'Unit 902',
          truckType: 'Semi Sleeper',
          equipmentType: 'DRY_VAN',
          trailerType: '53ft Standard Trailer',
          payloadCapacityLbs: 45000,
          currentLocationCity: 'Dallas',
          currentLocationState: 'TX',
          homeBaseCity: 'Dallas',
          homeBaseState: 'TX',
          status: 'AVAILABLE',
        },
      });

      const check2 = await checkFeatureEntitlement(testOrgId, 'TRUCK');
      expect(check2.allowed).toBe(false);
      expect(check2.reason).toContain('Truck limit reached');

      // Clean up test trucks
      await prisma.truck.deleteMany({ where: { organizationId: testOrgId } });
    });

    it('should atomically increment and enforce monthly AI Copilot requests quota', async () => {
      const periodKey = new Date().toISOString().slice(0, 7);

      // Increment 10 requests
      const count1 = await incrementUsageCounter(testOrgId, 'AI_REQUESTS', 10);
      expect(count1).toBe(10);

      const checkAi = await checkFeatureEntitlement(testOrgId, 'AI_REQUEST');
      expect(checkAi.allowed).toBe(true);
      expect(checkAi.currentCount).toBe(10);
      expect(checkAi.limit).toBe(50); // Free tier limit: 50
    });

    it('should block AI Copilot requests when quota is fully exhausted', async () => {
      const periodKey = new Date().toISOString().slice(0, 7);

      // Force counter to 50
      await prisma.usageCounter.update({
        where: {
          organizationId_metricKey_periodKey: {
            organizationId: testOrgId,
            metricKey: 'AI_REQUESTS',
            periodKey,
          },
        },
        data: { counterValue: 50 },
      });

      const checkExhausted = await checkFeatureEntitlement(testOrgId, 'AI_REQUEST');
      expect(checkExhausted.allowed).toBe(false);
      expect(checkExhausted.reason).toContain('quota exceeded');
    });

    it('should restrict advanced analytics on FREE tier', async () => {
      const analyticsCheck = await checkFeatureEntitlement(testOrgId, 'ADVANCED_ANALYTICS');
      expect(analyticsCheck.allowed).toBe(false);
      expect(analyticsCheck.reason).toContain('Professional or Enterprise');
    });
  });

  // ==========================================
  // 9.4: Billing API & Dashboard
  // ==========================================
  describe('9.4: Billing Dashboard API & Cancellation Handling', () => {
    it('should return complete billing dashboard structure via GET /api/billing', async () => {
      const req = new NextRequest('http://localhost:3000/api/billing');
      const res = await handleBillingGet(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.currentPlan).toBeDefined();
      expect(json.usage).toBeDefined();
      expect(json.usage.trucks).toBeDefined();
      expect(json.usage.aiRequests).toBeDefined();
      expect(json.availablePlans.length).toBe(4);
      expect(json.isSimulated).toBe(true);
    });

    it('should support scheduled cancellation without deleting records', async () => {
      const mock = new MockBillingProvider();
      const sub = await prisma.subscription.findFirst({
        where: { organizationId: testOrgId },
      });

      const cancelRes = await mock.cancelSubscription(sub!.id, true);
      expect(cancelRes.success).toBe(true);

      const updated = await prisma.subscription.findUnique({ where: { id: sub!.id } });
      expect(updated?.cancelAtPeriodEnd).toBe(true);
      expect(updated?.canceledAt).toBeDefined();
    });

    it('should allow revoking cancellation and resuming subscription', async () => {
      const mock = new MockBillingProvider();
      const sub = await prisma.subscription.findFirst({
        where: { organizationId: testOrgId },
      });

      const resumeRes = await mock.resumeSubscription(sub!.id);
      expect(resumeRes.success).toBe(true);

      const updated = await prisma.subscription.findUnique({ where: { id: sub!.id } });
      expect(updated?.cancelAtPeriodEnd).toBe(false);
      expect(updated?.status).toBe('ACTIVE');
    });
  });

  // ==========================================
  // 9.5: Webhook Security & Idempotency
  // ==========================================
  describe('9.5: Webhook Verification, Replay Defense & Idempotency', () => {
    it('should reject webhooks with malformed signatures when secret is enabled', async () => {
      const originalSecret = process.env.STRIPE_WEBHOOK_SECRET;
      process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret_123';

      try {
        const req = new NextRequest('http://localhost:3000/api/billing/webhook', {
          method: 'POST',
          headers: { 'stripe-signature': 'malformed_signature' },
          body: JSON.stringify({ type: 'payment_intent.succeeded' }),
        });

        const res = await handleWebhook(req);
        expect(res.status).toBe(400);
        const json = await res.json();
        expect(json.error).toContain('Malformed');
      } finally {
        process.env.STRIPE_WEBHOOK_SECRET = originalSecret;
      }
    });

    it('should reject replayed webhooks outside the 5-minute tolerance window', async () => {
      const originalSecret = process.env.STRIPE_WEBHOOK_SECRET;
      const secret = 'whsec_test_secret_456';
      process.env.STRIPE_WEBHOOK_SECRET = secret;

      try {
        const payload = JSON.stringify({ type: 'payment_intent.succeeded' });
        const oldTimestamp = Math.floor((Date.now() - 10 * 60 * 1000) / 1000); // 10 minutes ago
        const signedPayload = `${oldTimestamp}.${payload}`;
        const sig = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');

        const req = new NextRequest('http://localhost:3000/api/billing/webhook', {
          method: 'POST',
          headers: { 'stripe-signature': `t=${oldTimestamp},v1=${sig}` },
          body: payload,
        });

        const res = await handleWebhook(req);
        expect(res.status).toBe(400);
        const json = await res.json();
        expect(json.error).toContain('outside acceptable tolerance');
      } finally {
        process.env.STRIPE_WEBHOOK_SECRET = originalSecret;
      }
    });

    it('should process valid webhook and deduplicate exact replay idempotently', async () => {
      const eventId = `evt_test_${Date.now()}`;
      const payload = JSON.stringify({
        id: eventId,
        type: 'customer.subscription.updated',
        data: {
          object: {
            id: `sub_stripe_${Date.now()}`,
            customer: `mock-cust-${testOrgId}`,
            status: 'active',
            metadata: { planId: 'PROFESSIONAL' },
          },
        },
      });

      // 1. First delivery
      const req1 = new NextRequest('http://localhost:3000/api/billing/webhook', {
        method: 'POST',
        body: payload,
      });
      const res1 = await handleWebhook(req1);
      expect(res1.status).toBe(200);
      const json1 = await res1.json();
      expect(json1.status).toBe('processed');

      // 2. Duplicate redelivery
      const req2 = new NextRequest('http://localhost:3000/api/billing/webhook', {
        method: 'POST',
        body: payload,
      });
      const res2 = await handleWebhook(req2);
      expect(res2.status).toBe(200);
      const json2 = await res2.json();
      expect(json2.status).toBe('already_processed');
    });
  });

  // ==========================================
  // 9.6: Multi-Tenant Billing Isolation
  // ==========================================
  describe('9.6: Multi-Tenant Billing Isolation', () => {
    it('should strictly isolate customer subscriptions across organizations', async () => {
      await ensureOrganizationSubscription(foreignOrgId);

      const orgASubs = await prisma.subscription.findMany({ where: { organizationId: testOrgId } });
      const orgBSubs = await prisma.subscription.findMany({ where: { organizationId: foreignOrgId } });

      expect(orgASubs.length).toBeGreaterThan(0);
      expect(orgBSubs.length).toBeGreaterThan(0);

      // Verify no shared subscription IDs
      const aIds = orgASubs.map((s) => s.id);
      for (const bSub of orgBSubs) {
        expect(aIds.includes(bSub.id)).toBe(false);
      }
    });

    it('should isolate usage counters between organizations', async () => {
      const periodKey = new Date().toISOString().slice(0, 7);

      const countA = await incrementUsageCounter(testOrgId, 'AI_REQUESTS', 5);
      const countB = await incrementUsageCounter(foreignOrgId, 'AI_REQUESTS', 15);

      expect(countA).toBeGreaterThan(0);
      expect(countB).toBe(15);
      expect(countA).not.toBe(countB);
    });
  });
});
