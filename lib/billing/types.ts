/**
 * Phase 9.2 — Payment Provider Interface & Contracts
 */

export interface CreateCustomerParams {
  organizationId: string;
  email: string;
  name: string;
}

export interface CheckoutSessionParams {
  organizationId: string;
  userId: string;
  planId: string;
  billingInterval: 'monthly' | 'annual';
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSessionResult {
  sessionId: string;
  url: string;
  provider: 'MOCK' | 'STRIPE';
  isSimulated: boolean;
}

export interface CustomerPortalSessionParams {
  organizationId: string;
  returnUrl: string;
}

export interface CustomerPortalSessionResult {
  url: string;
  provider: 'MOCK' | 'STRIPE';
  isSimulated: boolean;
}

export interface WebhookProcessingResult {
  handled: boolean;
  eventType: string;
  eventId: string;
  subscriptionId?: string;
  status?: string;
}

export interface BillingProvider {
  readonly providerName: 'MOCK' | 'STRIPE';

  createCustomer(params: CreateCustomerParams): Promise<{ customerId: string }>;

  createCheckoutSession(params: CheckoutSessionParams): Promise<CheckoutSessionResult>;

  createPortalSession(params: CustomerPortalSessionParams): Promise<CustomerPortalSessionResult>;

  cancelSubscription(subscriptionId: string, atPeriodEnd: boolean): Promise<{ success: boolean; canceledAt: Date }>;

  resumeSubscription(subscriptionId: string): Promise<{ success: boolean }>;

  processWebhookEvent(payload: string, signature?: string): Promise<WebhookProcessingResult>;
}
