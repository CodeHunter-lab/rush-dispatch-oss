import { NextRequest, NextResponse } from 'next/server';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { getBillingProvider } from '@/lib/billing';

export const dynamic = 'force-dynamic';

/**
 * POST /api/billing/portal
 * Generates an authorized customer billing portal link.
 */
export async function POST(_req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const provider = getBillingProvider();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const returnUrl = `${appUrl}/settings/billing`;

    const portal = await provider.createPortalSession({
      organizationId: orgId,
      returnUrl,
    });

    return NextResponse.json(portal);
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to open customer portal session' },
      { status: 500 }
    );
  }
}
