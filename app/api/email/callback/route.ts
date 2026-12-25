import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateOAuthCallbackState, getEmailProvider, encryptToken } from '@/lib/email';
import { logAuditEvent } from '@/lib/audit/logger';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { code, state, redirectUri } = body;

    if (!code || !state) {
      return NextResponse.json(
        { error: 'Missing authorization code or state parameter' },
        { status: 400 }
      );
    }

    // 1. Verify signed OAuth state (CSRF & timeout protection)
    const statePayload = validateOAuthCallbackState(state);
    const { organizationId, userId, provider: providerName, codeVerifier } = statePayload;

    // 2. Exchange authorization code with provider
    const provider = getEmailProvider(providerName);
    const tokens = await provider.exchangeCode({
      code,
      codeVerifier,
      redirectUri: redirectUri || statePayload.redirectUri,
    });

    const emailAddress = tokens.emailAddress || `${providerName.toLowerCase()}_user@rushdispatch.com`;
    const displayName = tokens.displayName || `${providerName} Mailbox`;

    // 3. Encrypt tokens with AES-256-GCM
    const encryptedAccessToken = encryptToken(tokens.accessToken);
    const encryptedRefreshToken = tokens.refreshToken ? encryptToken(tokens.refreshToken) : null;
    const tokenExpiresAt = new Date(Date.now() + tokens.expiresInSeconds * 1000);

    // 4. Upsert account record strictly scoped to organization
    const account = await prisma.emailAccount.upsert({
      where: {
        organizationId_emailAddress: {
          organizationId,
          emailAddress,
        },
      },
      update: {
        userId: userId || undefined,
        status: 'CONNECTED',
        provider: providerName,
        displayName,
        encryptedAccessToken,
        ...(encryptedRefreshToken ? { encryptedRefreshToken } : {}),
        tokenExpiresAt,
        scope: tokens.scope,
        errorMessage: null,
      },
      create: {
        organizationId,
        userId,
        provider: providerName,
        emailAddress,
        displayName,
        encryptedAccessToken,
        encryptedRefreshToken,
        tokenExpiresAt,
        scope: tokens.scope,
        status: 'CONNECTED',
      },
    });

    await logAuditEvent({
      organizationId,
      entityType: 'EMAIL_ACCOUNT',
      entityId: account.id,
      action: 'UPDATE',
      details: { provider: providerName, emailAddress },
    });

    return NextResponse.json({
      success: true,
      account: {
        id: account.id,
        emailAddress: account.emailAddress,
        displayName: account.displayName,
        provider: account.provider,
        status: account.status,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'OAuth callback failed' },
      { status: 400 }
    );
  }
}
