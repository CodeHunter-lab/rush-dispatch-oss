import { NextRequest } from 'next/server';

export interface CronAuthResult {
  authorized: boolean;
  error?: string;
}

/**
 * Validates CRON_SECRET from Bearer token or custom x-cron-secret header
 * to protect scheduled background maintenance endpoints from unauthorized invocation.
 */
export function validateCronSecret(req: NextRequest): CronAuthResult {
  const configuredSecret = process.env.CRON_SECRET;

  if (!configuredSecret) {
    // If no secret configured in production, fail closed
    if (process.env.NODE_ENV === 'production') {
      return { authorized: false, error: 'CRON_SECRET is not configured on this server' };
    }
    // In local dev/test, fallback to default dev secret
    return { authorized: true };
  }

  // Check Authorization: Bearer <CRON_SECRET>
  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    if (token === configuredSecret) {
      return { authorized: true };
    }
  }

  // Check x-cron-secret header (used by Vercel Cron or custom runners)
  const headerSecret = req.headers.get('x-cron-secret');
  if (headerSecret && headerSecret.trim() === configuredSecret) {
    return { authorized: true };
  }

  return { authorized: false, error: 'Unauthorized: Invalid or missing cron secret' };
}
