import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Kubernetes / Container Liveness Probe
 * Lightweight check returning 200 to indicate the process is running.
 */
export async function GET() {
  return NextResponse.json(
    {
      alive: true,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}
