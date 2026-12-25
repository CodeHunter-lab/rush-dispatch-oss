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
    job: 'quota-reset',
    status: 'COMPLETED',
    currentPeriodKey: '',
    checkedSubscriptions: 0,
    renewedPeriods: 0,
    errors: [] as string[],
    durationMs: 0,
  };

  try {
    const now = new Date();
    const periodKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    summary.currentPeriodKey = periodKey;

    // Find active subscriptions
    const activeSubscriptions = await prisma.subscription.findMany({
      where: { status: 'ACTIVE' },
      take: 50,
    });

    summary.checkedSubscriptions = activeSubscriptions.length;

    for (const sub of activeSubscriptions) {
      try {
        // Check if usage counters exist for this period
        const existingCounters = await prisma.usageCounter.findMany({
          where: {
            organizationId: sub.organizationId,
            periodKey,
          },
        });

        if (existingCounters.length === 0) {
          // Initialize fresh counters for the new billing cycle
          const metrics = ['AI_REQUESTS', 'EMAIL_PARSED', 'FLEET_UNITS', 'DOCUMENT_OCR'];
          for (const metric of metrics) {
            await prisma.usageCounter.create({
              data: {
                organizationId: sub.organizationId,
                metricKey: metric,
                periodKey,
                counterValue: 0,
                limitValue: 500, // Default baseline quota
              },
            });
          }
          summary.renewedPeriods++;
        }
      } catch (err: any) {
        summary.errors.push(`Sub ${sub.id}: ${err.message}`);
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
