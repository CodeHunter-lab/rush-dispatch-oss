import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { getGeminiProviderStatus } from '@/lib/ai/gemini';

export const dynamic = 'force-dynamic';

export interface IntegrationSummary {
  id: string;
  name: string;
  category: 'AI' | 'COMMUNICATION' | 'BILLING' | 'TELEMATICS' | 'STORAGE';
  status: 'CONNECTED' | 'CONFIGURED' | 'MOCK_MODE' | 'NOT_CONFIGURED' | 'REQUIRES_VERIFICATION';
  provider: string;
  details: string;
  isSimulated: boolean;
  metadata?: Record<string, any>;
}

/**
 * GET /api/integrations/status
 * Returns sanitized, tenant-scoped operational status of all external services.
 * Strictly redacts all secret keys, tokens, and credentials.
 */
export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();

    // 1. Gemini AI
    const geminiStatus = getGeminiProviderStatus();
    const aiSummary: IntegrationSummary = {
      id: 'gemini-ai',
      name: 'Google Gemini AI Copilot',
      category: 'AI',
      status: geminiStatus.configured ? 'CONFIGURED' : 'MOCK_MODE',
      provider: geminiStatus.provider.toUpperCase(),
      details: geminiStatus.configured
        ? `Configured with model ${geminiStatus.model}`
        : 'Running in offline procedural rules mode with zero external network calls',
      isSimulated: !geminiStatus.configured,
      metadata: {
        model: geminiStatus.model,
        hasApiKey: geminiStatus.configured,
      },
    };

    // 2. Email Accounts (Gmail & Outlook)
    const emailAccounts = await prisma.emailAccount.findMany({
      where: { organizationId: orgId },
      select: {
        id: true,
        provider: true,
        emailAddress: true,
        displayName: true,
        status: true,
        lastSyncAt: true,
        errorMessage: true,
      },
    });

    const gmailAccount = emailAccounts.find((a) => a.provider === 'GMAIL' && a.status === 'CONNECTED');
    const gmailConfigured = Boolean(process.env.GMAIL_CLIENT_ID && process.env.GMAIL_CLIENT_SECRET);

    const gmailSummary: IntegrationSummary = {
      id: 'google-gmail',
      name: 'Google Gmail & Workspace',
      category: 'COMMUNICATION',
      status: gmailAccount
        ? 'CONNECTED'
        : gmailConfigured
        ? 'CONFIGURED'
        : 'NOT_CONFIGURED',
      provider: 'GMAIL',
      details: gmailAccount
        ? `Connected to ${gmailAccount.emailAddress} (Last sync: ${gmailAccount.lastSyncAt ? new Date(gmailAccount.lastSyncAt).toLocaleString() : 'Pending'})`
        : gmailConfigured
        ? 'Google Cloud OAuth configured. Ready for dispatcher account link.'
        : 'OAuth client credentials not configured. Local mock provider available in Broker Communications.',
      isSimulated: !gmailAccount && !gmailConfigured,
      metadata: {
        connectedEmail: gmailAccount?.emailAddress,
        accountId: gmailAccount?.id,
      },
    };

    const outlookAccount = emailAccounts.find((a) => a.provider === 'OUTLOOK' && a.status === 'CONNECTED');
    const outlookConfigured = Boolean(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET);

    const outlookSummary: IntegrationSummary = {
      id: 'microsoft-outlook',
      name: 'Microsoft Outlook / Office 365',
      category: 'COMMUNICATION',
      status: outlookAccount
        ? 'CONNECTED'
        : outlookConfigured
        ? 'CONFIGURED'
        : 'NOT_CONFIGURED',
      provider: 'OUTLOOK',
      details: outlookAccount
        ? `Connected to ${outlookAccount.emailAddress} (Last sync: ${outlookAccount.lastSyncAt ? new Date(outlookAccount.lastSyncAt).toLocaleString() : 'Pending'})`
        : outlookConfigured
        ? 'Azure App Registration configured. Ready for dispatcher account link.'
        : 'Microsoft Graph credentials not configured. Local mock provider available in Broker Communications.',
      isSimulated: !outlookAccount && !outlookConfigured,
      metadata: {
        connectedEmail: outlookAccount?.emailAddress,
        accountId: outlookAccount?.id,
      },
    };

    // 3. Stripe Billing
    const hasStripeSecret = Boolean(
      process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY.startsWith('sk_test_')
    );
    const hasWebhookSecret = Boolean(process.env.STRIPE_WEBHOOK_SECRET);
    const billingProviderEnv = (process.env.BILLING_PROVIDER || 'MOCK').toUpperCase();

    const billingSummary: IntegrationSummary = {
      id: 'stripe-billing',
      name: 'Stripe SaaS Billing & Invoicing',
      category: 'BILLING',
      status:
        billingProviderEnv === 'STRIPE' && hasStripeSecret
          ? 'CONFIGURED'
          : 'MOCK_MODE',
      provider: billingProviderEnv,
      details:
        billingProviderEnv === 'STRIPE' && hasStripeSecret
          ? `Stripe test mode active (Webhook: ${hasWebhookSecret ? 'Signed & Verified' : 'Pending webhook secret'})`
          : 'Local mock billing simulation active. Upgrades and downgrades processed instantly with zero credit card charges.',
      isSimulated: billingProviderEnv !== 'STRIPE' || !hasStripeSecret,
      metadata: {
        hasTestKey: hasStripeSecret,
        hasWebhookSecret,
        provider: billingProviderEnv,
      },
    };

    // 4. Telematics & ELD
    const telematicsConnections = await prisma.telematicsConnection.findMany({
      where: { organizationId: orgId },
      include: {
        _count: { select: { deviceMappings: true } },
      },
    });

    const activeConnection = telematicsConnections.find((c) => c.status === 'CONNECTED');
    const telematicsSummary: IntegrationSummary = {
      id: 'fleet-telematics',
      name: 'Fleet Telematics & GPS Tracking',
      category: 'TELEMATICS',
      status: activeConnection
        ? activeConnection.provider === 'MOCK'
          ? 'MOCK_MODE'
          : 'CONNECTED'
        : 'NOT_CONFIGURED',
      provider: activeConnection ? activeConnection.provider : 'UNCONFIGURED',
      details: activeConnection
        ? `Connected to ${activeConnection.provider} (${activeConnection._count.deviceMappings} vehicle mappings active)`
        : 'No telematics provider connected. Enable Mock Telematics in Fleet Tracking for realistic simulated US interstate tracking.',
      isSimulated: !activeConnection || activeConnection.provider === 'MOCK',
      metadata: {
        connectionId: activeConnection?.id,
        mappingsCount: activeConnection?._count.deviceMappings || 0,
        availableProviders: ['MOCK', 'SAMSARA', 'MOTIVE', 'GEOTAB'],
      },
    };

    // 5. Document Storage
    const storageProvider = (process.env.STORAGE_PROVIDER || 'local').toLowerCase();
    const hasS3Config = Boolean(
      process.env.S3_BUCKET_NAME && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
    );

    const storageSummary: IntegrationSummary = {
      id: 'document-storage',
      name: 'Document & Proof of Delivery (POD) Storage',
      category: 'STORAGE',
      status: storageProvider === 's3' && hasS3Config ? 'CONFIGURED' : 'MOCK_MODE',
      provider: storageProvider.toUpperCase(),
      details:
        storageProvider === 's3' && hasS3Config
          ? `S3-compatible bucket "${process.env.S3_BUCKET_NAME}" in ${process.env.S3_REGION || 'us-east-1'}`
          : 'Local sandbox storage active. Files saved securely in tenant-isolated directories.',
      isSimulated: storageProvider !== 's3' || !hasS3Config,
      metadata: {
        storageType: storageProvider,
        bucketName: process.env.S3_BUCKET_NAME || 'local',
      },
    };

    return NextResponse.json({
      success: true,
      integrations: [aiSummary, gmailSummary, outlookSummary, billingSummary, telematicsSummary, storageSummary],
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    if (error?.message?.includes('Unauthorized')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json(
      { error: error?.message || 'Failed to fetch integrations status' },
      { status: 500 }
    );
  }
}
