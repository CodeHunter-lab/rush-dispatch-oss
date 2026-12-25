import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

async function getExpectedStagingToken(password: string): Promise<string> {
  const secret = process.env.AUTH_SECRET || 'rush-staging-gatekeeper-secret';
  const msgBuffer = new TextEncoder().encode(`${password}:${secret}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `granted:${hashHex}`;
}

export async function middleware(request: NextRequest) {
  // Extract or generate unique correlation Request ID
  const requestId = request.headers.get('x-request-id') || crypto.randomUUID();

  // Clone the request headers and add x-request-id
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-request-id', requestId);

  const stagingPassword = process.env.STAGING_ACCESS_PASSWORD;
  const { pathname } = request.nextUrl;
  const normalizedPath = pathname.toLowerCase();

  // Enforce Staging Gatekeeper when STAGING_ACCESS_PASSWORD is configured
  if (stagingPassword) {
    const isExemptPath =
      normalizedPath.startsWith('/api/health') ||
      normalizedPath.startsWith('/api/cron') ||
      normalizedPath === '/api/auth/staging-access' ||
      normalizedPath === '/staging-access';

    if (!isExemptPath) {
      const headerKey = request.headers.get('x-staging-access-key');
      const accessCookie = request.cookies.get('rush_staging_access')?.value;
      const expectedToken = await getExpectedStagingToken(stagingPassword);

      const isAuthorized =
        (headerKey && headerKey === stagingPassword) ||
        (accessCookie && accessCookie === expectedToken);

      if (!isAuthorized) {
        if (normalizedPath.startsWith('/api/')) {
          return NextResponse.json(
            { error: 'Staging environment is restricted. Valid staging authentication required.' },
            { status: 401, headers: { 'x-request-id': requestId } }
          );
        }

        const url = request.nextUrl.clone();
        url.pathname = '/staging-access';
        return NextResponse.redirect(url);
      }
    }
  }

  // Set response headers with correlation ID
  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  response.headers.set('x-request-id', requestId);
  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
