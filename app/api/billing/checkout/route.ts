import { NextRequest, NextResponse } from 'next/server';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { getBillingProvider } from '@/lib/billing';
import { SUBSCRIPTION_PLANS, SubscriptionTierId } from '@/lib/billing/plans';
import { logAuditEvent } from '@/lib/audit/logger';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

const checkoutSchema = z.object({
  planId: z.string().min(1),
  billingInterval: z.enum(['monthly', 'annual']).default('monthly'),
});

/**
 * POST /api/billing/checkout
 * Initiates an authorized checkout or simulated upgrade session.
 */
export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const body = await req.json();
    const { planId, billingInterval } = checkoutSchema.parse(body);

    const plan = SUBSCRIPTION_PLANS[planId.toUpperCase() as SubscriptionTierId];
    if (!plan) {
      return NextResponse.json({ error: `Invalid plan: ${planId}` }, { status: 400 });
    }

    const provider = getBillingProvider();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const successUrl = `${appUrl}/settings/billing?checkout_success=true`;
    const cancelUrl = `${appUrl}/settings/billing?checkout_canceled=true`;

    const session = await provider.createCheckoutSession({
      organizationId: orgId,
      userId: 'dispatcher',
      planId: plan.id,
      billingInterval,
      successUrl,
      cancelUrl,
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: 'LOAD',
      entityId: session.sessionId,
      action: 'UPDATE',
      details: {
        action: 'CHECKOUT_INITIATED',
        planId: plan.id,
        billingInterval,
        provider: session.provider,
        isSimulated: session.isSimulated,
      },
    });

    return NextResponse.json(session);
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to initiate checkout session' },
      { status: 500 }
    );
  }
}
