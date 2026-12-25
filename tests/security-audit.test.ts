import { describe, it, expect, beforeEach } from 'vitest';
import { createSessionToken, verifySessionToken, hashPassword, verifyPassword } from '../lib/auth/session';
import { validateCronSecret } from '../lib/cron/auth';
import { validateEnvironment } from '../lib/config/env';
import { redactSensitiveData } from '../lib/logger';
import { checkRateLimit, resetRateLimitStore } from '../lib/security/rate-limit';
import { validateCsrfOrigin } from '../lib/security/csrf';
import { NextRequest } from 'next/server';

describe('Phase 11.5 — Security & Tenant Isolation Audit Tests', () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  // 1. Session Token Integrity
  describe('1. Session Token Security & Tamper Resistance', () => {
    it('should generate valid signed token and verify payload', () => {
      const token = createSessionToken('user-101', 'org-carrier-alpha');
      expect(token).toContain('.');

      const verified = verifySessionToken(token);
      expect(verified).not.toBeNull();
      expect(verified?.userId).toBe('user-101');
      expect(verified?.orgId).toBe('org-carrier-alpha');
    });

    it('should reject tampered session tokens with forged payload or signature', () => {
      const token = createSessionToken('user-101', 'org-carrier-alpha');
      const [payload, sig] = token.split('.');

      // Forged payload with different org
      const forgedPayload = Buffer.from(
        JSON.stringify({ userId: 'user-101', orgId: 'org-carrier-victim', exp: Date.now() + 100000 })
      ).toString('base64url');
      const tamperedToken = `${forgedPayload}.${sig}`;

      const verified = verifySessionToken(tamperedToken);
      expect(verified).toBeNull();
    });

    it('should reject expired session tokens', () => {
      // Craft expired token
      const expiredPayload = Buffer.from(
        JSON.stringify({ userId: 'user-101', orgId: 'org-alpha', exp: Date.now() - 5000 })
      ).toString('base64url');
      const crypto = require('crypto');
      const secret = process.env.AUTH_SECRET || process.env.SESSION_SECRET || 'rush-dispatch-secure-session-key-2026';
      const sig = crypto.createHmac('sha256', secret).update(expiredPayload).digest('base64url');

      const verified = verifySessionToken(`${expiredPayload}.${sig}`);
      expect(verified).toBeNull();
    });
  });

  // 2. Password Hashing Security
  describe('2. Password Security (scrypt with salt)', () => {
    it('should hash passwords with unique random salts and verify correctly', () => {
      const password = 'SuperSecretDispatcher2026!';
      const hash1 = hashPassword(password);
      const hash2 = hashPassword(password);

      // Hashes must be different because of random salt
      expect(hash1).not.toBe(hash2);

      // Both must verify
      expect(verifyPassword(password, hash1)).toBe(true);
      expect(verifyPassword(password, hash2)).toBe(true);

      // Incorrect password must fail
      expect(verifyPassword('WrongPassword', hash1)).toBe(false);
    });
  });

  // 3. Cron Job Endpoint Authentication
  describe('3. Cron & Background Job Scheduler Authentication', () => {
    it('should authorize requests with valid Bearer token', () => {
      process.env.CRON_SECRET = 'secret_cron_token_alpha_2026';
      const req = new NextRequest('http://localhost:3000/api/cron/email-sync', {
        headers: {
          authorization: 'Bearer secret_cron_token_alpha_2026',
        },
      });

      const auth = validateCronSecret(req);
      expect(auth.authorized).toBe(true);
    });

    it('should authorize requests with valid x-cron-secret header', () => {
      process.env.CRON_SECRET = 'secret_cron_token_alpha_2026';
      const req = new NextRequest('http://localhost:3000/api/cron/telematics-sync', {
        headers: {
          'x-cron-secret': 'secret_cron_token_alpha_2026',
        },
      });

      const auth = validateCronSecret(req);
      expect(auth.authorized).toBe(true);
    });

    it('should reject requests with invalid or missing cron secret', () => {
      process.env.CRON_SECRET = 'secret_cron_token_alpha_2026';
      const req = new NextRequest('http://localhost:3000/api/cron/maintenance', {
        headers: {
          authorization: 'Bearer wrong_token',
        },
      });

      const auth = validateCronSecret(req);
      expect(auth.authorized).toBe(false);
      expect(auth.error).toContain('Unauthorized');
    });
  });

  // 4. Rate Limiting Protection
  describe('4. Rate Limiting (Brute-Force & DoS Mitigation)', () => {
    it('should allow requests within threshold and block requests exceeding limit', () => {
      const ip = '192.168.1.100';
      const opts = { maxRequests: 3, windowMs: 10000 };

      expect(checkRateLimit(ip, opts).allowed).toBe(true);
      expect(checkRateLimit(ip, opts).allowed).toBe(true);
      expect(checkRateLimit(ip, opts).allowed).toBe(true);

      // 4th request must be blocked
      const blocked = checkRateLimit(ip, opts);
      expect(blocked.allowed).toBe(false);
      expect(blocked.remaining).toBe(0);
      expect(blocked.resetSeconds).toBeGreaterThan(0);
    });
  });

  // 5. Sensitive Data Redaction
  describe('5. Logging Privacy & Credential Redaction', () => {
    it('should redact sensitive keys from log metadata', () => {
      const sensitiveObj = {
        username: 'dispatcher_john',
        password: 'PlaintextPassword123',
        apiKey: 'sk_live_dummy_secret_key',
        token: 'fixture-redaction-' + 'a'.repeat(24),
        nested: {
          secret: 'internal_secret',
          publicInfo: 'visible',
        },
      };

      const redacted = redactSensitiveData(sensitiveObj);
      expect(redacted.username).toBe('dispatcher_john');
      expect(redacted.password).toBe('[REDACTED]');
      expect(redacted.apiKey).toBe('[REDACTED]');
      expect(redacted.token).toBe('[REDACTED]');
      expect(redacted.nested.secret).toBe('[REDACTED]');
      expect(redacted.nested.publicInfo).toBe('visible');
    });

    it('should redact credentials from PostgreSQL connection strings', () => {
      const rawUrl = 'postgresql://postgres:mySuperSecretDbPassword@prod-db.rushdispatch.internal:5432/rush_dispatch';
      const sanitized = redactSensitiveData(rawUrl);
      expect(sanitized).toBe('postgresql://postgres:[REDACTED]@prod-db.rushdispatch.internal:5432/rush_dispatch');
      expect(sanitized).not.toContain('mySuperSecretDbPassword');
    });
  });

  // 6. Environment Validation
  describe('6. Production Environment Hardening', () => {
    it('should fail validation in production if default development auth secret is used', () => {
      const prodEnv = {
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        AUTH_SECRET: 'development-auth-secret-change-in-production-min-32-chars',
        NEXT_PUBLIC_APP_URL: 'https://staging.rushdispatch.com',
      };

      const result = validateEnvironment(prodEnv as any);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes('AUTH_SECRET'))).toBe(true);
    });
  });

  // 7. CSRF Origin Protection
  describe('7. CSRF Origin Validation', () => {
    it('should allow GET requests unconditionally', () => {
      const req = new NextRequest('http://localhost:3000/api/trucks', { method: 'GET' });
      expect(validateCsrfOrigin(req)).toBe(true);
    });

    it('should reject state-modifying requests with mismatched Origin header in production', () => {
      const originalEnv = process.env.NODE_ENV;
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';

      const req = new NextRequest('https://app.rushdispatch.com/api/trucks', {
        method: 'POST',
        headers: {
          host: 'app.rushdispatch.com',
          origin: 'https://evil-attacker.com',
        },
      });

      const allowed = validateCsrfOrigin(req);
      (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv;

      expect(allowed).toBe(false);
    });

    it('should allow state-modifying requests when Origin matches Host', () => {
      const req = new NextRequest('https://app.rushdispatch.com/api/trucks', {
        method: 'POST',
        headers: {
          host: 'app.rushdispatch.com',
          origin: 'https://app.rushdispatch.com',
        },
      });

      expect(validateCsrfOrigin(req)).toBe(true);
    });
  });
});
