import { NextRequest, NextResponse } from 'next/server';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { getEmailProvider, createOAuthState, generatePkce, EmailProviderName } from '@/lib/email';
import { prisma } from '@/lib/prisma';
import { encryptToken } from '@/lib/email/crypto';
import { logAuditEvent } from '@/lib/audit/logger';
import { checkFeatureEntitlement } from '@/lib/billing/entitlements';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const body = await req.json().catch(() => ({}));

    // Phase 9.3: Entitlement limit check for email accounts
    const entitlement = await checkFeatureEntitlement(orgId, 'EMAIL_ACCOUNT');
    if (!entitlement.allowed) {
      return NextResponse.json(
        { error: entitlement.reason, code: 'ENTITLEMENT_LIMIT_REACHED', limit: entitlement.limit },
        { status: 403 }
      );
    }

    const providerName: EmailProviderName = (body.provider || 'MOCK').toUpperCase() as EmailProviderName;
    const redirectUri = body.redirectUri || `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/email/callback`;

    // 1. Generate PKCE & Signed State
    const pkce = generatePkce();
    const state = createOAuthState({
      organizationId: orgId,
      userId: body.userId || 'dispatcher',
      provider: providerName,
      redirectUri,
      codeVerifier: pkce.codeVerifier,
    });

    const provider = getEmailProvider(providerName);

    // 2. Special fast-path for Mock provider: auto-provision connected account in development
    if (providerName === 'MOCK') {
      const mockEmail = body.emailAddress || 'dispatcher@rushdispatch.com';
      const existing = await prisma.emailAccount.findFirst({
        where: { organizationId: orgId, emailAddress: mockEmail },
      });

      const account = existing
        ? await prisma.emailAccount.update({
            where: { id: existing.id },
            data: {
              status: 'CONNECTED',
              provider: 'MOCK',
              displayName: 'Rush Dispatch Mock Mailbox',
              encryptedAccessToken: encryptToken('mock_access_token_active'),
              encryptedRefreshToken: encryptToken('mock_refresh_token_active'),
              tokenExpiresAt: new Date(Date.now() + 3600 * 1000 * 24),
              errorMessage: null,
            },
          })
        : await prisma.emailAccount.create({
            data: {
              organizationId: orgId,
              emailAddress: mockEmail,
              displayName: 'Rush Dispatch Mock Mailbox',
              provider: 'MOCK',
              status: 'CONNECTED',
              encryptedAccessToken: encryptToken('mock_access_token_active'),
              encryptedRefreshToken: encryptToken('mock_refresh_token_active'),
              tokenExpiresAt: new Date(Date.now() + 3600 * 1000 * 24),
            },
          });

      await logAuditEvent({
        organizationId: orgId,
        entityType: 'EMAIL_ACCOUNT',
        entityId: account.id,
        action: 'CREATE',
        details: { provider: 'MOCK', email: mockEmail },
      });

      return NextResponse.json({
        success: true,
        provider: 'MOCK',
        account: {
          id: account.id,
          emailAddress: account.emailAddress,
          displayName: account.displayName,
          provider: account.provider,
          status: account.status,
        },
        message: 'Mock email provider connected successfully',
      });
    }

    // 3. For real providers (Gmail / Outlook), generate authorization URL
    const authUrl = await provider.getAuthUrl({
      state,
      codeChallenge: pkce.codeChallenge,
      redirectUri,
    });

    return NextResponse.json({
      success: true,
      provider: providerName,
      authUrl,
      state,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to initiate email provider connection' },
      { status: 400 }
    );
  }
}
