import { NextRequest } from 'next/server';

/**
 * Validates request Origin and Referer against the trusted host
 * to mitigate Cross-Site Request Forgery (CSRF) on state-modifying endpoints.
 */
export function validateCsrfOrigin(req: NextRequest): boolean {
  // Safe methods do not require CSRF validation
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }

  // Non-browser / CLI / server-to-server calls with Bearer tokens or cron secrets bypass origin check
  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return true;
  }

  const origin = req.headers.get('origin');
  const host = req.headers.get('host');

  if (origin && host) {
    try {
      const originUrl = new URL(origin);
      if (originUrl.host === host) {
        return true;
      }
    } catch {
      return false;
    }
  }

  // Fallback to Referer header if Origin is absent
  const referer = req.headers.get('referer');
  if (referer && host) {
    try {
      const refererUrl = new URL(referer);
      if (refererUrl.host === host) {
        return true;
      }
    } catch {
      return false;
    }
  }

  // In development and test environments, allow localhost without explicit Origin
  if (process.env.NODE_ENV !== 'production') {
    return true;
  }

  return false;
}
