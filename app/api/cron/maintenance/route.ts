import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateCronSecret } from '@/lib/cron/auth';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = validateCronSecret(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  const startTime = Date.now();
  const summary = {
    job: 'system-maintenance',
    status: 'COMPLETED',
    expiredTicketsCleaned: 0,
    staleGpsCleaned: 0,
    errors: [] as string[],
    durationMs: 0,
  };

  try {
    const now = new Date();

    // 1. Expire outdated email approval tickets
    const expiredTickets = await prisma.emailSendApproval.updateMany({
      where: {
        status: 'PENDING',
        expiresAt: { lt: now },
      },
      data: {
        status: 'EXPIRED',
      },
    });
    summary.expiredTicketsCleaned = expiredTickets.count;

    // 2. Prune old GPS observations older than 30 days (keep recent breadcrumbs)
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const prunedGps = await prisma.truckGpsObservation.deleteMany({
      where: {
        observationTime: { lt: thirtyDaysAgo },
      },
    });
    summary.staleGpsCleaned = prunedGps.count;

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
