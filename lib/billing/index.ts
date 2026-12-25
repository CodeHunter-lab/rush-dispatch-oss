import { BillingProvider } from './types';
import { MockBillingProvider } from './providers/mock';
import { StripeBillingProvider } from './providers/stripe';

let mockInstance: MockBillingProvider | null = null;
let stripeInstance: StripeBillingProvider | null = null;

export function getBillingProvider(): BillingProvider {
  // If BILLING_PROVIDER is explicitly set to STRIPE and configured, return Stripe
  if (process.env.BILLING_PROVIDER === 'STRIPE') {
    if (!stripeInstance) {
      stripeInstance = new StripeBillingProvider();
    }
    if (stripeInstance.isConfigured()) {
      return stripeInstance;
    }
  }

  // Default to Mock Billing Provider for safe offline development
  if (!mockInstance) {
    mockInstance = new MockBillingProvider();
  }
  return mockInstance;
}
