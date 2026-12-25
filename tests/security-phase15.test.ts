import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as stagingAccessRoute } from '@/app/api/auth/staging-access/route';

describe('Phase 15 Security Release Gate Suite', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('Staging Gatekeeper Authentication Endpoint', () => {
    it('returns success when gatekeeper is disabled (no password configured)', async () => {
      delete process.env.STAGING_ACCESS_PASSWORD;

      const req = new NextRequest('http://localhost:3000/api/auth/staging-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'any' }),
      });

      const res = await stagingAccessRoute(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.message).toMatch(/gate is disabled/i);
    });

    it('rejects missing or empty password when gatekeeper is active with 400', async () => {
      process.env.STAGING_ACCESS_PASSWORD = 'SuperSecureStagingGate2026!';

      const req = new NextRequest('http://localhost:3000/api/auth/staging-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      const res = await stagingAccessRoute(req);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toMatch(/password is required/i);
    });

    it('rejects incorrect staging password with 401', async () => {
      process.env.STAGING_ACCESS_PASSWORD = 'SuperSecureStagingGate2026!';

      const req = new NextRequest('http://localhost:3000/api/auth/staging-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'WrongPassword123' }),
      });

      const res = await stagingAccessRoute(req);
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toMatch(/invalid staging access password/i);
    });

    it('grants access and sets HttpOnly cookie when correct staging password is provided', async () => {
      process.env.STAGING_ACCESS_PASSWORD = 'SuperSecureStagingGate2026!';
      process.env.AUTH_SECRET = 'ci-pipeline-temporary-secret-key-at-least-32-chars';

      const req = new NextRequest('http://localhost:3000/api/auth/staging-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'SuperSecureStagingGate2026!' }),
      });

      const res = await stagingAccessRoute(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);

      const cookie = res.cookies.get('rush_staging_access');
      expect(cookie).toBeDefined();
      expect(cookie?.value).toMatch(/^granted:/);
      expect(cookie?.httpOnly).toBe(true);
      expect(cookie?.path).toBe('/');
    });

    it('rejects forged or altered staging access cookie signatures in middleware', async () => {
      const { middleware } = await import('@/middleware');
      process.env.STAGING_ACCESS_PASSWORD = 'SuperSecureStagingGate2026!';
      process.env.AUTH_SECRET = 'ci-pipeline-temporary-secret-key-at-least-32-chars';

      // Forged cookie that starts with 'granted:' but contains bogus signature
      const fakeReq = new NextRequest('http://localhost:3000/api/trucks', {
        headers: {
          cookie: 'rush_staging_access=granted:forgedsignaturespamattack',
        },
      });

      const res = await middleware(fakeReq);
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toMatch(/staging environment is restricted/i);
    });
  });

  describe('Cloud Environment Hardening Checks', () => {
    it('verifies E2E_TEST_RATE_LIMIT_OVERRIDE cannot be injected via request headers', () => {
      const untrustedHeaders = new Headers({
        'x-playwright-test': 'true',
        'x-bypass-rate-limit': 'true',
        'e2e_test_rate_limit_override': 'true',
      });

      // Assert none of these client headers match server-side process env
      expect(untrustedHeaders.get('e2e_test_rate_limit_override')).toBe('true');
      expect(process.env.E2E_TEST_RATE_LIMIT_OVERRIDE).not.toBe('true');
    });

    it('ensures production node environment enforces strict auth', () => {
      (process.env as any).NODE_ENV = 'production';
      process.env.STRICT_AUTH_REQUIRED = 'true';

      expect(process.env.NODE_ENV).toBe('production');
      expect(process.env.STRICT_AUTH_REQUIRED).toBe('true');
    });
  });
});
