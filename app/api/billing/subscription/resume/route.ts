import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { getBillingProvider } from '@/lib/billing';
import { logAuditEvent } from '@/lib/audit/logger';

export const dynamic = 'force-dynamic';

/**
 * POST /api/billing/subscription/resume
 * Revokes scheduled cancellation and resumes active subscription.
 */
export async function POST(_req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();

    const sub = await prisma.subscription.findFirst({
      where: {
        organizationId: orgId,
        cancelAtPeriodEnd: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!sub) {
      return NextResponse.json({ error: 'No subscription scheduled for cancellation found' }, { status: 404 });
    }

    const provider = getBillingProvider();
    const result = await provider.resumeSubscription(sub.id);

    await logAuditEvent({
      organizationId: orgId,
      entityType: 'LOAD',
      entityId: sub.id,
      action: 'UPDATE',
      details: { action: 'SUBSCRIPTION_RESUMED' },
    });

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to resume subscription' },
      { status: 500 }
    );
  }
}
