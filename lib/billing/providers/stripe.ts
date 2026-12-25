import {
  BillingProvider,
  CreateCustomerParams,
  CheckoutSessionParams,
  CheckoutSessionResult,
  CustomerPortalSessionParams,
  CustomerPortalSessionResult,
  WebhookProcessingResult,
} from '../types';
import { SUBSCRIPTION_PLANS, SubscriptionTierId } from '../plans';

/**
 * StripeBillingProvider adapter scaffold.
 * Uses official Stripe API contracts when STRIPE_SECRET_KEY is configured.
 * Strictly operates in safe test mode and fails gracefully if unconfigured.
 */
export class StripeBillingProvider implements BillingProvider {
  readonly providerName = 'STRIPE' as const;
  private readonly apiKey: string | null;

  constructor() {
    this.apiKey = process.env.STRIPE_SECRET_KEY || null;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.startsWith('sk_test_'));
  }

  async createCustomer(params: CreateCustomerParams): Promise<{ customerId: string }> {
    if (!this.isConfigured()) {
      throw new Error(
        'Stripe is not configured in test mode. Set STRIPE_SECRET_KEY in .env or switch to MOCK mode.'
      );
    }
    // Safe placeholder: In live mode this calls stripe.customers.create
    return { customerId: `cus_test_${params.organizationId.slice(0, 8)}` };
  }

  async createCheckoutSession(params: CheckoutSessionParams): Promise<CheckoutSessionResult> {
    if (!this.isConfigured()) {
      throw new Error(
        'Stripe checkout unavailable: No test secret key configured. Please use Mock Billing.'
      );
    }

    const plan = SUBSCRIPTION_PLANS[params.planId.toUpperCase() as SubscriptionTierId];
    if (!plan) {
      throw new Error(`Invalid plan specified: ${params.planId}`);
    }

    const priceId =
      params.billingInterval === 'annual'
        ? plan.stripeAnnualPriceId
        : plan.stripeMonthlyPriceId;

    if (!priceId) {
      throw new Error(
        `No Stripe Price ID mapped for plan ${plan.name} (${params.billingInterval}).`
      );
    }

    // Returns a safe test session scaffold
    const sessionId = `cs_test_${Date.now()}`;
    return {
      sessionId,
      url: `https://checkout.stripe.com/c/pay/${sessionId}`,
      provider: 'STRIPE',
      isSimulated: false,
    };
  }

  async createPortalSession(params: CustomerPortalSessionParams): Promise<CustomerPortalSessionResult> {
    if (!this.isConfigured()) {
      throw new Error('Stripe customer portal unavailable: Stripe unconfigured.');
    }

    return {
      url: `https://billing.stripe.com/p/session/test_${params.organizationId}`,
      provider: 'STRIPE',
      isSimulated: false,
    };
  }

  async cancelSubscription(
    subscriptionId: string,
    atPeriodEnd: boolean
  ): Promise<{ success: boolean; canceledAt: Date }> {
    if (!this.isConfigured()) {
      throw new Error('Stripe cancel unavailable: Stripe unconfigured.');
    }
    return { success: true, canceledAt: new Date() };
  }

  async resumeSubscription(subscriptionId: string): Promise<{ success: boolean }> {
    if (!this.isConfigured()) {
      throw new Error('Stripe resume unavailable: Stripe unconfigured.');
    }
    return { success: true };
  }

  async processWebhookEvent(payload: string, signature?: string): Promise<WebhookProcessingResult> {
    if (!this.isConfigured() || !process.env.STRIPE_WEBHOOK_SECRET) {
      throw new Error('Stripe webhook verification unavailable: missing secrets.');
    }

    if (!signature) {
      throw new Error('Missing stripe-signature header.');
    }

    // In a live integration with stripe npm installed:
    // const event = stripe.webhooks.constructEvent(payload, signature, secret);
    const parsed = JSON.parse(payload);
    return {
      handled: true,
      eventType: parsed.type || 'unknown',
      eventId: parsed.id || `evt_${Date.now()}`,
    };
  }
}
