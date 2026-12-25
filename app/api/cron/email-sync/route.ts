import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateCronSecret } from '@/lib/cron/auth';
import { syncEmailAccount } from '@/lib/email/sync';

export const dynamic = 'force-dynamic';

const BATCH_LIMIT = 10;
const MIN_SYNC_INTERVAL_MS = 4 * 60 * 1000; // 4 minutes duplicate run protection

export async function POST(req: NextRequest) {
  const auth = validateCronSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  const startTime = Date.now();
  const summary = {
    job: 'email-sync',
    status: 'COMPLETED',
    processedAccounts: 0,
    newMessagesSynced: 0,
    skippedRecentlySynced: 0,
    errors: [] as string[],
    durationMs: 0,
  };

  try {
    // 1. Fetch connected accounts bounded by batch limit
    const accounts = await prisma.emailAccount.findMany({
      where: { status: 'CONNECTED' },
      take: BATCH_LIMIT,
      orderBy: { updatedAt: 'asc' }, // Prioritize least recently updated
    });

    const now = Date.now();

    for (const acc of accounts) {
      // Duplicate execution check
      const lastSync = acc.lastSyncAt ? new Date(acc.lastSyncAt).getTime() : 0;
      if (now - lastSync < MIN_SYNC_INTERVAL_MS) {
        summary.skippedRecentlySynced++;
        continue;
      }

      try {
        // Run sync strictly scoped to the account's tenant organization
        const res = await syncEmailAccount({
          accountId: acc.id,
          organizationId: acc.organizationId,
          limit: 15,
        });

        summary.processedAccounts++;
        summary.newMessagesSynced += res.newSynced || 0;

        // Update lastSyncAt timestamp
        await prisma.emailAccount.update({
          where: { id: acc.id },
          data: { lastSyncAt: new Date() },
        });
      } catch (err: any) {
        summary.errors.push(`Account ${acc.id} (${acc.emailAddress}): ${err.message}`);
      }
    }

    summary.durationMs = Date.now() - startTime;
    return NextResponse.json(summary);
  } catch (error: any) {
    summary.status = 'FAILED';
    summary.durationMs = Date.now() - startTime;
    summary.errors.push(error.message);
    return NextResponse.json(summary, { status: 500 });
  }
}

// Support GET for testing and Vercel Cron invocation
export async function GET(req: NextRequest) {
  return POST(req);
}
