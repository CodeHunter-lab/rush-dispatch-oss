import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as loginRoute } from '@/app/api/auth/login/route';
import { resetRateLimitStore, validateRateLimitConfiguration } from '@/lib/security/rate-limit';
import { getCurrentSession, createSessionToken, ensureDefaultOrganization } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';

describe('Phase 14 Security Hardening & Rate Limiting Verification', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetRateLimitStore();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetRateLimitStore();
  });

  describe('Priority A: Rate Limit Test Header Bypass Closure', () => {
    it('should strictly reject attempts to bypass rate limiting via X-Playwright-Test header', async () => {
      // Ensure server does NOT have internal test override flag set
      delete process.env.E2E_TEST_RATE_LIMIT_OVERRIDE;
      resetRateLimitStore();

      // Send 10 failed login requests carrying an attacker-supplied X-Playwright-Test header
      for (let i = 0; i < 10; i++) {
        const req = new NextRequest('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-playwright-test': 'true', // Attacker attempting bypass
            'x-forwarded-for': '198.51.100.42',
          },
          body: JSON.stringify({
            email: 'attacker@rushdispatch.test',
            password: 'BadPassword123!',
          }),
        });

        const res = await loginRoute(req);
        expect(res.status).toBe(401);
      }

      // 11th request must receive HTTP 429 Too Many Requests, proving the header was ignored
      const req11 = new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-playwright-test': 'true', // Attacker still attempting bypass
          'x-forwarded-for': '198.51.100.42',
        },
        body: JSON.stringify({
          email: 'attacker@rushdispatch.test',
          password: 'BadPassword123!',
        }),
      });

      const res11 = await loginRoute(req11);
      expect(res11.status).toBe(429);
      const json = await res11.json();
      expect(json.error).toMatch(/too many requests/i);
    });

    it('allows higher limit only when internal server process has explicit E2E_TEST_RATE_LIMIT_OVERRIDE set', async () => {
      (process.env as any).NODE_ENV = 'test';
      process.env.E2E_TEST_RATE_LIMIT_OVERRIDE = 'true';
      resetRateLimitStore();

      // With internal server flag, 11th request should NOT be throttled to 10
      for (let i = 0; i < 11; i++) {
        const req = new NextRequest('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '198.51.100.99',
          },
          body: JSON.stringify({
            email: 'tester@rushdispatch.test',
            password: 'WrongPassword!',
          }),
        });

        const res = await loginRoute(req);
        expect(res.status).toBe(401); // 401 instead of 429
      }
    });
  });

  describe('Priority B: Distributed Rate Limiting & Safe Failures', () => {
    it('validates rate limit configuration and flags missing Redis in production', () => {
      (process.env as any).NODE_ENV = 'production';
      delete process.env.REDIS_URL;
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.REQUIRE_DISTRIBUTED_RATE_LIMIT;

      const config = validateRateLimitConfiguration();
      expect(config.valid).toBe(true);
      expect(config.backend).toBe('memory');
      expect(config.warnings.length).toBeGreaterThan(0);
      expect(config.warnings[0]).toMatch(/in-memory rate limiting/i);
    });

    it('fails configuration validation when distributed rate limit is mandated without Redis', () => {
      (process.env as any).NODE_ENV = 'production';
      process.env.REQUIRE_DISTRIBUTED_RATE_LIMIT = 'true';
      delete process.env.REDIS_URL;
      delete process.env.UPSTASH_REDIS_REST_URL;

      const config = validateRateLimitConfiguration();
      expect(config.valid).toBe(false);
      expect(config.warnings.some((w) => w.includes('CRITICAL'))).toBe(true);
    });
  });

  describe('Priority C: Session & Tenant Authorization Boundaries', () => {
    it('strictly requires authentication in production when no session cookie is provided', async () => {
      (process.env as any).NODE_ENV = 'production';
      const fakeReq = { cookies: { get: () => undefined }, headers: { get: () => null } };

      await expect(getCurrentSession(fakeReq)).rejects.toThrow(/Unauthorized: Authentication required/i);
    });

    it('rejects tampered or forged HMAC session tokens with 401', async () => {
      const forgedToken = 'user123:org456:9999999999999:invalidhmacsignature';
      const fakeReq = {
        cookies: { get: (name: string) => (name === 'rush_session' ? { value: forgedToken } : undefined) },
        headers: { get: () => null },
      };

      await expect(getCurrentSession(fakeReq)).rejects.toThrow(/Unauthorized: Invalid or expired session token/i);
    });
  });
});
