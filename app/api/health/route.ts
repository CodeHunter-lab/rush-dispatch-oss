import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getStorageProvider } from '@/lib/storage';

export const dynamic = 'force-dynamic';

export async function GET() {
  const timestamp = new Date().toISOString();
  const uptimeSeconds = Math.floor(process.uptime());

  let databaseStatus: 'connected' | 'disconnected' = 'disconnected';
  let databaseLatencyMs = 0;
  let isHealthy = true;

  try {
    const dbStart = Date.now();
    // Non-destructive read check
    await prisma.organization.count();
    databaseLatencyMs = Date.now() - dbStart;
    databaseStatus = 'connected';
  } catch (error) {
    databaseStatus = 'disconnected';
    isHealthy = false;
  }

  const storage = getStorageProvider();
  const storageStatus = storage ? 'ready' : 'unavailable';

  const healthPayload = {
    status: isHealthy ? 'healthy' : 'degraded',
    timestamp,
    version: '0.1.0',
    service: 'rush-dispatch-api',
    uptimeSeconds,
    checks: {
      database: {
        status: databaseStatus,
        latencyMs: databaseLatencyMs,
      },
      storage: {
        status: storageStatus,
        provider: storage.providerName,
      },
    },
  };

  return NextResponse.json(healthPayload, {
    status: isHealthy ? 200 : 503,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
