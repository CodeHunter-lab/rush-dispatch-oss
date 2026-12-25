import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { getEmailProvider, decryptToken, EmailProviderName } from '@/lib/email';
import { logAuditEvent } from '@/lib/audit/logger';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const body = await req.json().catch(() => ({}));
    const { accountId } = body;

    if (!accountId) {
      return NextResponse.json({ error: 'accountId is required' }, { status: 400 });
    }

    // 1. Verify account ownership
    const account = await prisma.emailAccount.findFirst({
      where: { id: accountId, organizationId: orgId },
    });

    if (!account) {
      return NextResponse.json({ error: 'Email account not found' }, { status: 404 });
    }

    // 2. Revoke token with provider if supported and token exists
    if (account.encryptedAccessToken) {
      try {
        const plainToken = decryptToken(account.encryptedAccessToken);
        const provider = getEmailProvider(account.provider as EmailProviderName);
        await provider.revokeToken(plainToken);
      } catch {
        // Revocation failure should not prevent disconnecting in local database
      }
    }

    // 3. Clear sensitive tokens and mark disconnected
    const updated = await prisma.emailAccount.update({
      where: { id: accountId },
      data: {
        status: 'DISCONNECTED',
        encryptedAccessToken: null,
        encryptedRefreshToken: null,
        tokenExpiresAt: null,
        errorMessage: 'Disconnected by dispatcher',
      },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: 'EMAIL_ACCOUNT',
      entityId: account.id,
      action: 'UPDATE',
      details: { action: 'DISCONNECT', email: account.emailAddress },
    });

    return NextResponse.json({
      success: true,
      message: `Account ${updated.emailAddress} disconnected successfully`,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to disconnect account' },
      { status: 500 }
    );
  }
}
