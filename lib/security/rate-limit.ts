import { NextRequest, NextResponse } from 'next/server';

export interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs?: number;    // e.g. 60,000 ms (1 minute)
  maxRequests?: number; // e.g. 10 requests per window
  endpointName?: string; // Optional identifier context for metrics/logging
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetSeconds: number;
  backend: 'memory' | 'distributed';
}

export interface RateLimiterBackend {
  check(identifier: string, windowMs: number, maxRequests: number): Promise<RateLimitResult> | RateLimitResult;
  reset(): Promise<void> | void;
}

/**
 * In-memory sliding-window store for single-instance, test, and dev environments.
 */
class MemoryRateLimiterBackend implements RateLimiterBackend {
  private store = new Map<string, RateLimitEntry>();

  check(identifier: string, windowMs: number, maxRequests: number): RateLimitResult {
    const now = Date.now();
    const entry = this.store.get(identifier);

    if (!entry || now > entry.resetAt) {
      this.store.set(identifier, {
        count: 1,
        resetAt: now + windowMs,
      });
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - 1),
        resetSeconds: Math.ceil(windowMs / 1000),
        backend: 'memory',
      };
    }

    if (entry.count >= maxRequests) {
      const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      return {
        allowed: false,
        remaining: 0,
        resetSeconds,
        backend: 'memory',
      };
    }

    entry.count += 1;
    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - entry.count),
      resetSeconds,
      backend: 'memory',
    };
  }

  reset(): void {
    this.store.clear();
  }
}

// Active singleton backend
let activeBackend: RateLimiterBackend = new MemoryRateLimiterBackend();

/**
 * Configure a custom or distributed rate-limit backend (e.g. Redis, Upstash)
 */
export function setRateLimiterBackend(backend: RateLimiterBackend): void {
  activeBackend = backend;
}

/**
 * Extract client IP address safely from standard reverse proxy and cloud headers.
 */
export function getClientIp(req: NextRequest | { headers: Headers }): string {
  const headers = req.headers;
  
  // 1. Cloudflare
  const cfConnectingIp = headers.get('cf-connecting-ip');
  if (cfConnectingIp) return cfConnectingIp.trim();

  // 2. Standard X-Forwarded-For (take the first client IP in the chain)
  const xForwardedFor = headers.get('x-forwarded-for');
  if (xForwardedFor) {
    const firstIp = xForwardedFor.split(',')[0].trim();
    if (firstIp) return firstIp;
  }

  // 3. X-Real-IP (Nginx / Railway / Render)
  const xRealIp = headers.get('x-real-ip');
  if (xRealIp) return xRealIp.trim();

  return '127.0.0.1';
}

/**
 * Synchronous rate limiter check (uses active memory backend or synchronous cache)
 */
export function checkRateLimit(
  identifier: string,
  options: RateLimitOptions = {}
): RateLimitResult {
  const windowMs = options.windowMs || 60 * 1000;
  const maxRequests = options.maxRequests || 20;

  // In production serverless multi-instance environments, check if strict fail-closed policy is mandated
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.REQUIRE_DISTRIBUTED_RATE_LIMIT === 'true' &&
    !process.env.REDIS_URL &&
    !process.env.UPSTASH_REDIS_REST_URL
  ) {
    return {
      allowed: false,
      remaining: 0,
      resetSeconds: 60,
      backend: 'distributed',
    };
  }

  const result = activeBackend.check(identifier, windowMs, maxRequests);
  if (result instanceof Promise) {
    // If backend is async, fallback to synchronous memory for direct callers
    const memBackend = new MemoryRateLimiterBackend();
    return memBackend.check(identifier, windowMs, maxRequests);
  }
  return result;
}

/**
 * Asynchronous rate limiter check supporting distributed backend adapters
 */
export async function checkRateLimitAsync(
  identifier: string,
  options: RateLimitOptions = {}
): Promise<RateLimitResult> {
  const windowMs = options.windowMs || 60 * 1000;
  const maxRequests = options.maxRequests || 20;

  if (
    process.env.NODE_ENV === 'production' &&
    process.env.REQUIRE_DISTRIBUTED_RATE_LIMIT === 'true' &&
    !process.env.REDIS_URL &&
    !process.env.UPSTASH_REDIS_REST_URL
  ) {
    return {
      allowed: false,
      remaining: 0,
      resetSeconds: 60,
      backend: 'distributed',
    };
  }

  return await activeBackend.check(identifier, windowMs, maxRequests);
}

/**
 * Helper to build standard rate limit response headers
 */
export function buildRateLimitHeaders(result: RateLimitResult, maxRequests: number): Record<string, string> {
  return {
    'X-RateLimit-Limit': maxRequests.toString(),
    'X-RateLimit-Remaining': result.remaining.toString(),
    'X-RateLimit-Reset': result.resetSeconds.toString(),
    'Retry-After': (!result.allowed ? result.resetSeconds : 0).toString(),
  };
}

/**
 * Convenience helper to enforce rate limit on a request and return a 429 response if exceeded.
 */
export function enforceRateLimit(
  req: NextRequest,
  options: RateLimitOptions = {}
): NextResponse | null {
  const clientIp = getClientIp(req);
  const identifier = options.endpointName ? `${options.endpointName}:${clientIp}` : clientIp;
  const max = options.maxRequests || 20;

  const result = checkRateLimit(identifier, options);
  if (!result.allowed) {
    return NextResponse.json(
      {
        error: 'Too many requests. Please try again later.',
        retryAfterSeconds: result.resetSeconds,
      },
      {
        status: 429,
        headers: buildRateLimitHeaders(result, max),
      }
    );
  }
  return null;
}

/**
 * Validates rate limit environment configuration.
 * Returns { valid: boolean, backend: string, isDistributed: boolean, warnings: string[] }.
 */
export function validateRateLimitConfiguration(): {
  valid: boolean;
  backend: string;
  isDistributed: boolean;
  warnings: string[];
} {
  const isProd = process.env.NODE_ENV === 'production';
  const requireDistributed = process.env.REQUIRE_DISTRIBUTED_RATE_LIMIT === 'true';
  const hasRedis = Boolean(process.env.REDIS_URL || process.env.UPSTASH_REDIS_REST_URL);
  const warnings: string[] = [];

  if (isProd && !hasRedis) {
    if (requireDistributed) {
      warnings.push('CRITICAL: REQUIRE_DISTRIBUTED_RATE_LIMIT is enabled but no REDIS_URL or UPSTASH_REDIS_REST_URL configured. Rate limiter will fail-closed.');
    } else {
      warnings.push('NOTICE: Production instance using in-memory rate limiting. Multi-instance serverless deployments should configure Redis for distributed tracking.');
    }
  }

  return {
    valid: requireDistributed ? hasRedis : true,
    backend: hasRedis ? 'distributed' : 'memory',
    isDistributed: hasRedis,
    warnings,
  };
}

/**
 * Resets rate limit store (for testing)
 */
export function resetRateLimitStore(): void {
  activeBackend.reset();
}
