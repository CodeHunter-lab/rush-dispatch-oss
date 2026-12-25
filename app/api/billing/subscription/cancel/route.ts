import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { getBillingProvider } from '@/lib/billing';
import { logAuditEvent } from '@/lib/audit/logger';

export const dynamic = 'force-dynamic';

/**
 * POST /api/billing/subscription/cancel
 * Cancels the current organization's subscription (at period end).
 */
export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const body = await req.json().catch(() => ({}));
    const atPeriodEnd = body.atPeriodEnd !== false;

    const sub = await prisma.subscription.findFirst({
      where: {
        organizationId: orgId,
        status: { in: ['ACTIVE', 'TRIALING'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!sub) {
      return NextResponse.json({ error: 'No active subscription found to cancel' }, { status: 404 });
    }

    const provider = getBillingProvider();
    const result = await provider.cancelSubscription(sub.id, atPeriodEnd);

    await logAuditEvent({
      organizationId: orgId,
      entityType: 'LOAD',
      entityId: sub.id,
      action: 'UPDATE',
      details: {
        action: 'SUBSCRIPTION_CANCELED',
        atPeriodEnd,
        canceledAt: result.canceledAt,
      },
    });

    return NextResponse.json({ success: true, canceledAt: result.canceledAt });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to cancel subscription' },
      { status: 500 }
    );
  }
}
