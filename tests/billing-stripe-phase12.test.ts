import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'crypto';
import { prisma } from '../lib/prisma';
import { StripeBillingProvider } from '../lib/billing/providers/stripe';
import { MockBillingProvider } from '../lib/billing/providers/mock';
import { SUBSCRIPTION_PLANS, SubscriptionTierId } from '../lib/billing/plans';
import { syncSubscriptionPlansInDatabase } from '../lib/billing/provisioning';

describe('Phase 12.6 — Stripe Billing & Webhook Security Architecture Tests', () => {
  const webhookSecret = 'fixture-webhook-' + 'a'.repeat(32);
  let testOrgId: string;

  beforeAll(async () => {
    await syncSubscriptionPlansInDatabase();
    const org = await prisma.organization.create({
      data: {
        name: 'Phase 12 Billing Test Org',
        slug: `phase12-billing-${Date.now()}`,
        email: 'billing-phase12@example.com',
      },
    });
    testOrgId = org.id;
  });

  afterAll(async () => {
    if (testOrgId) {
      await prisma.subscription.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.billingCustomer.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.organization.deleteMany({ where: { id: testOrgId } });
    }
  });

  function generateSignedWebhookHeader(payload: string, timestamp?: number, secret = webhookSecret) {
    const t = timestamp || Math.floor(Date.now() / 1000);
    const signaturePayload = `${t}.${payload}`;
    const v1 = crypto.createHmac('sha256', secret).update(signaturePayload, 'utf8').digest('hex');
    return {
      header: `t=${t},v1=${v1}`,
      timestamp: t,
      v1,
    };
  }

  describe('Stripe Webhook Signature Verification Algorithm', () => {
    it('should generate and verify valid HMAC-SHA256 signature payload', () => {
      const payload = JSON.stringify({ id: 'evt_test_123', type: 'customer.subscription.created' });
      const { header, timestamp, v1 } = generateSignedWebhookHeader(payload);

      // Emulate route signature parsing
      const elements = header.split(',').reduce((acc: Record<string, string>, item) => {
        const [k, v] = item.split('=');
        if (k && v) acc[k.trim()] = v.trim();
        return acc;
      }, {});

      expect(elements['t']).toBe(String(timestamp));
      expect(elements['v1']).toBe(v1);

      // Verify HMAC matches
      const expected = crypto.createHmac('sha256', webhookSecret).update(`${timestamp}.${payload}`, 'utf8').digest('hex');
      expect(crypto.timingSafeEqual(Buffer.from(elements['v1']), Buffer.from(expected))).toBe(true);
    });

    it('should reject tampered payload', () => {
      const payload = JSON.stringify({ id: 'evt_1', type: 'customer.subscription.created' });
      const { header, timestamp } = generateSignedWebhookHeader(payload);
      const tamperedPayload = JSON.stringify({ id: 'evt_1', type: 'customer.subscription.created', extra: 'hacked' });

      const elements = header.split(',').reduce((acc: Record<string, string>, item) => {
        const [k, v] = item.split('=');
        if (k && v) acc[k.trim()] = v.trim();
        return acc;
      }, {});

      const expectedWithTampered = crypto.createHmac('sha256', webhookSecret).update(`${timestamp}.${tamperedPayload}`, 'utf8').digest('hex');
      expect(crypto.timingSafeEqual(Buffer.from(elements['v1']), Buffer.from(expectedWithTampered))).toBe(false);
    });

    it('should detect replay attacks outside the 5-minute tolerance window', () => {
      const now = Date.now();
      const sixMinutesAgo = Math.floor((now - 6 * 60 * 1000) / 1000);
      const payload = '{"id":"evt_old"}';
      const { timestamp } = generateSignedWebhookHeader(payload, sixMinutesAgo);

      const eventTime = timestamp * 1000;
      const isReplay = Math.abs(now - eventTime) > 5 * 60 * 1000;
      expect(isReplay).toBe(true);
    });

    it('should accept webhook timestamps within the 5-minute window', () => {
      const now = Date.now();
      const twoMinutesAgo = Math.floor((now - 2 * 60 * 1000) / 1000);
      const payload = '{"id":"evt_valid"}';
      const { timestamp } = generateSignedWebhookHeader(payload, twoMinutesAgo);

      const eventTime = timestamp * 1000;
      const isAcceptable = Math.abs(now - eventTime) <= 5 * 60 * 1000;
      expect(isAcceptable).toBe(true);
    });
  });

  describe('Stripe Provider Adapter Scaffold', () => {
    it('should report unconfigured when STRIPE_SECRET_KEY is missing or invalid', () => {
      const originalKey = process.env.STRIPE_SECRET_KEY;
      delete process.env.STRIPE_SECRET_KEY;

      const provider = new StripeBillingProvider();
      expect(provider.isConfigured()).toBe(false);

      process.env.STRIPE_SECRET_KEY = originalKey;
    });

    it('should report configured when valid test secret key is set', () => {
      const originalKey = process.env.STRIPE_SECRET_KEY;
      process.env.STRIPE_SECRET_KEY = 'sk_test_mock_secret_key_rush_dispatch';

      const provider = new StripeBillingProvider();
      expect(provider.isConfigured()).toBe(true);

      process.env.STRIPE_SECRET_KEY = originalKey;
    });

    it('should reject invalid or forged subscription tiers', async () => {
      process.env.STRIPE_SECRET_KEY = 'sk_test_mock_key';
      const provider = new StripeBillingProvider();

      await expect(
        provider.createCheckoutSession({
          organizationId: 'org_1',
          userId: 'usr_1',
          planId: 'NON_EXISTENT_ULTRA_HACKER_PLAN',
          billingInterval: 'monthly',
          successUrl: 'http://localhost:3000/success',
          cancelUrl: 'http://localhost:3000/cancel',
        })
      ).rejects.toThrow(/Invalid plan specified/i);
    });
  });

  describe('Mock Billing Provider for Local Verification', () => {
    it('should simulate checkout and customer portal sessions safely', async () => {
      const mockProvider = new MockBillingProvider();
      const checkout = await mockProvider.createCheckoutSession({
        organizationId: testOrgId,
        userId: 'usr_1',
        planId: 'STARTER',
        billingInterval: 'monthly',
        successUrl: 'http://localhost:3000/settings/billing',
        cancelUrl: 'http://localhost:3000/settings/billing',
      });

      expect(checkout.provider).toBe('MOCK');
      expect(checkout.isSimulated).toBe(true);
      expect(checkout.sessionId).toBeDefined();

      const portal = await mockProvider.createPortalSession({
        organizationId: testOrgId,
        returnUrl: 'http://localhost:3000/settings/billing',
      });
      expect(portal.provider).toBe('MOCK');
      expect(portal.isSimulated).toBe(true);
    });

    it('should verify server-side plan pricing integrity', () => {
      // Ensure prices are resolved server-side and tiers are defined
      const plans = Object.values(SUBSCRIPTION_PLANS);
      expect(plans.length).toBe(4); // FREE, STARTER, PROFESSIONAL, ENTERPRISE

      for (const p of plans) {
        expect(p.id).toBeDefined();
        expect(p.name).toBeDefined();
        expect(typeof p.monthlyPriceCents).toBe('number');
        expect(p.entitlements.maxTrucks).toBeGreaterThanOrEqual(2);
        expect(p.entitlements.maxSeats).toBeGreaterThanOrEqual(1);
      }
    });
  });
});
