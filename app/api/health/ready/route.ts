import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getStorageProvider } from '@/lib/storage';

export const dynamic = 'force-dynamic';

/**
 * Kubernetes / Cloud Orchestrator Readiness Probe
 * Verifies that the service can actively serve database queries and storage operations.
 */
export async function GET() {
  const start = Date.now();
  let dbOk = false;
  let dbLatency = 0;
  let storageOk = false;

  try {
    const dbStart = Date.now();
    await prisma.organization.count();
    dbLatency = Date.now() - dbStart;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  try {
    const storage = getStorageProvider();
    storageOk = Boolean(storage);
  } catch {
    storageOk = false;
  }

  // Staging / Production critical secrets validation
  const missingSecrets: string[] = [];
  const isStagingOrProd = process.env.NODE_ENV === 'production' || process.env.STRICT_STAGING_CONFIG === 'true';
  if (isStagingOrProd) {
    if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 16) {
      missingSecrets.push('AUTH_SECRET');
    }
    if (!process.env.CRON_SECRET || process.env.CRON_SECRET.length < 16) {
      missingSecrets.push('CRON_SECRET');
    }
  }

  const configOk = missingSecrets.length === 0;
  const isReady = dbOk && storageOk && configOk;

  return NextResponse.json(
    {
      ready: isReady,
      timestamp: new Date().toISOString(),
      latencyMs: Date.now() - start,
      database: {
        connected: dbOk,
        latencyMs: dbLatency,
      },
      storage: {
        ready: storageOk,
      },
      config: {
        valid: configOk,
        ...(missingSecrets.length > 0 ? { missingSecrets } : {}),
      },
    },
    {
      status: isReady ? 200 : 503,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}
