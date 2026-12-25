import { prisma } from '../../prisma';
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

export class MockBillingProvider implements BillingProvider {
  readonly providerName = 'MOCK' as const;

  async createCustomer(params: CreateCustomerParams): Promise<{ customerId: string }> {
    const customerId = `mock-cust-${params.organizationId}`;
    return { customerId };
  }

  async createCheckoutSession(params: CheckoutSessionParams): Promise<CheckoutSessionResult> {
    const plan = SUBSCRIPTION_PLANS[params.planId.toUpperCase() as SubscriptionTierId];
    if (!plan) {
      throw new Error(`Invalid plan specified: ${params.planId}`);
    }

    const sessionId = `mock_cs_${Date.now()}_${params.organizationId.slice(0, 8)}`;

    // Update or create subscription immediately in mock mode with SIMULATED provenance
    const now = new Date();
    const periodDays = params.billingInterval === 'annual' ? 365 : 30;
    const periodEnd = new Date(now.getTime() + periodDays * 24 * 60 * 60 * 1000);

    const existingSub = await prisma.subscription.findFirst({
      where: { organizationId: params.organizationId },
      orderBy: { createdAt: 'desc' },
    });

    const sub = await prisma.subscription.upsert({
      where: { id: existingSub?.id || 'non-existent' },
      create: {
        organizationId: params.organizationId,
        planId: plan.id,
        status: 'ACTIVE',
        provider: 'MOCK',
        providerSubscriptionId: `mock-sub-${Date.now()}`,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
        metadataJson: JSON.stringify({
          isSimulated: true,
          billingInterval: params.billingInterval,
          sessionId,
        }),
      },
      update: {
        planId: plan.id,
        status: 'ACTIVE',
        provider: 'MOCK',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
        canceledAt: null,
        metadataJson: JSON.stringify({
          isSimulated: true,
          billingInterval: params.billingInterval,
          sessionId,
          upgradedAt: now.toISOString(),
        }),
      },
    });

    // Record subscription event
    await prisma.subscriptionEvent.create({
      data: {
        subscriptionId: sub.id,
        eventType: existingSub ? 'UPGRADED' : 'CREATED',
        fromPlanId: existingSub?.planId || null,
        toPlanId: plan.id,
        reason: `Simulated checkout upgrade to ${plan.name} (${params.billingInterval})`,
        metadataJson: JSON.stringify({ isSimulated: true, sessionId }),
      },
    });

    // Create a mock billing invoice
    const amountCents =
      params.billingInterval === 'annual' ? plan.annualPriceCents : plan.monthlyPriceCents;

    await prisma.billingInvoice.create({
      data: {
        organizationId: params.organizationId,
        provider: 'MOCK',
        providerInvoiceId: `mock-inv-${Date.now()}`,
        invoiceNumber: `MOCK-INV-${Date.now().toString().slice(-6)}`,
        amountDueCents: amountCents,
        amountPaidCents: amountCents,
        currency: 'USD',
        status: 'PAID',
        periodStart: now,
        periodEnd,
        paidAt: now,
        metadataJson: JSON.stringify({ isSimulated: true, planId: plan.id }),
      },
    });

    // Record audit event
    await prisma.billingAuditEvent.create({
      data: {
        organizationId: params.organizationId,
        userId: params.userId,
        action: 'PLAN_CHANGED',
        detailsJson: JSON.stringify({
          toPlanId: plan.id,
          billingInterval: params.billingInterval,
          provider: 'MOCK',
          isSimulated: true,
        }),
      },
    });

    // Safe simulated callback URL redirecting back to Rush Dispatch settings
    const defaultBase = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const returnUrl = new URL(params.successUrl || `${defaultBase}/settings/billing`);
    returnUrl.searchParams.set('session_id', sessionId);
    returnUrl.searchParams.set('mock_simulated', 'true');

    return {
      sessionId,
      url: returnUrl.toString(),
      provider: 'MOCK',
      isSimulated: true,
    };
  }

  async createPortalSession(params: CustomerPortalSessionParams): Promise<CustomerPortalSessionResult> {
    const defaultBase = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const returnUrl = new URL(params.returnUrl || `${defaultBase}/settings/billing`);
    returnUrl.searchParams.set('portal_simulated', 'true');

    return {
      url: returnUrl.toString(),
      provider: 'MOCK',
      isSimulated: true,
    };
  }

  async cancelSubscription(
    subscriptionId: string,
    atPeriodEnd: boolean
  ): Promise<{ success: boolean; canceledAt: Date }> {
    const sub = await prisma.subscription.findUnique({
      where: { id: subscriptionId },
    });

    if (!sub) {
      throw new Error(`Subscription not found: ${subscriptionId}`);
    }

    const now = new Date();
    await prisma.subscription.update({
      where: { id: subscriptionId },
      data: {
        cancelAtPeriodEnd: atPeriodEnd,
        canceledAt: now,
        status: atPeriodEnd ? sub.status : 'CANCELED',
      },
    });

    await prisma.subscriptionEvent.create({
      data: {
        subscriptionId,
        eventType: 'CANCELED',
        reason: atPeriodEnd ? 'Scheduled cancellation at period end' : 'Immediate cancellation',
      },
    });

    return { success: true, canceledAt: now };
  }

  async resumeSubscription(subscriptionId: string): Promise<{ success: boolean }> {
    const sub = await prisma.subscription.findUnique({
      where: { id: subscriptionId },
    });

    if (!sub) {
      throw new Error(`Subscription not found: ${subscriptionId}`);
    }

    await prisma.subscription.update({
      where: { id: subscriptionId },
      data: {
        cancelAtPeriodEnd: false,
        canceledAt: null,
        status: 'ACTIVE',
      },
    });

    await prisma.subscriptionEvent.create({
      data: {
        subscriptionId,
        eventType: 'RESUMED',
        reason: 'Subscription cancellation revoked by user',
      },
    });

    return { success: true };
  }

  async processWebhookEvent(payload: string): Promise<WebhookProcessingResult> {
    const parsed = JSON.parse(payload);
    return {
      handled: true,
      eventType: parsed.type || 'mock.event',
      eventId: `mock_evt_${Date.now()}`,
    };
  }
}
