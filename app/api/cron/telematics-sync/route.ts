import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateCronSecret } from '@/lib/cron/auth';
import { syncTelematicsConnection } from '@/lib/telematics/sync';

export const dynamic = 'force-dynamic';

const BATCH_LIMIT = 10;
const MIN_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes

export async function POST(req: NextRequest) {
  const auth = validateCronSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  const startTime = Date.now();
  const summary = {
    job: 'telematics-sync',
    status: 'COMPLETED',
    processedConnections: 0,
    locationsIngested: 0,
    dutyEventsIngested: 0,
    skippedRecentlySynced: 0,
    errors: [] as string[],
    durationMs: 0,
  };

  try {
    const connections = await prisma.telematicsConnection.findMany({
      where: { status: 'CONNECTED' },
      take: BATCH_LIMIT,
      orderBy: { updatedAt: 'asc' },
    });

    const now = Date.now();

    for (const conn of connections) {
      const lastSync = conn.lastSyncAt ? new Date(conn.lastSyncAt).getTime() : 0;
      if (now - lastSync < MIN_INTERVAL_MS) {
        summary.skippedRecentlySynced++;
        continue;
      }

      try {
        const res = await syncTelematicsConnection({
          connectionId: conn.id,
          organizationId: conn.organizationId,
        });

        summary.processedConnections++;
        summary.locationsIngested += res.locationsIngested || 0;
        summary.dutyEventsIngested += res.dutyEventsIngested || 0;
      } catch (err: any) {
        summary.errors.push(`Connection ${conn.id}: ${err.message}`);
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

export async function GET(req: NextRequest) {
  return POST(req);
}
