import { describe, it, expect } from 'vitest';
import { evaluateTruckLoadMatch } from '../lib/matching/evaluator';
import { calculateGreatCircleDistanceMiles } from '../lib/telematics/gps';
import { checkRateLimit, resetRateLimitStore } from '../lib/security/rate-limit';
import { createSessionToken, verifySessionToken } from '../lib/auth/session';
import { computeBodyHash } from '../lib/email/sending';
import { prisma } from '../lib/prisma';
import type { TruckUnit, LoadRecord } from '../lib/types';

describe('Phase 13.7 — Performance, Reliability & Computational Benchmarks', () => {
  const sampleTruck: TruckUnit = {
    id: 'truck-perf-1',
    unitNumber: 'UNIT-PERF-99',
    name: 'Freightliner Cascadia Benchmark',
    truckType: 'SEMI_TRUCK',
    equipmentType: 'DRY_VAN',
    trailerType: 'DRY_VAN',
    payloadCapacityLbs: 45000,
    currentLocationCity: 'Chicago',
    currentLocationState: 'IL',
    homeBaseCity: 'Chicago',
    homeBaseState: 'IL',
    status: 'AVAILABLE',
    maxDeadheadMiles: 150,
    fuelMpg: 6.5,
    driverCostPerMile: 0.65,
    maintenanceCostPerMile: 0.15,
    insuranceCostPerMile: 0.12,
    locationUpdatedAt: new Date().toISOString(),
    preferredRegions: ['Midwest', 'South'],
    fuelPricePerGallonDefault: 3.85,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const sampleLoad: LoadRecord = {
    id: 'load-perf-1',
    refNumber: 'CHR-PERF-101',
    brokerName: 'Echo Global Logistics',
    brokerageCompany: 'Echo Worldwide',
    rawListingText: 'Dry van benchmark shipment Chicago to Dallas',
    originCity: 'Chicago',
    originState: 'IL',
    destinationCity: 'Dallas',
    destinationState: 'TX',
    pickupDate: '2026-11-01',
    deliveryDate: '2026-11-03',
    equipmentRequired: 'DRY_VAN',
    commodity: 'General Freight',
    weightLbs: 42000,
    loadedMiles: 920,
    loadedMilesProvenance: 'CALCULATED',
    offeredRate: 2760,
    rateProvenance: 'VERIFIED_FACT',
    stopsCount: 2,
    status: 'UNDER_REVIEW',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  it('Benchmark 1: Deterministic Truck-to-Load Matching Engine Throughput', () => {
    const iterations = 5000;
    const start = performance.now();

    for (let i = 0; i < iterations; i++) {
      const result = evaluateTruckLoadMatch(sampleTruck, sampleLoad);
      expect(result.status).toBe('COMPATIBLE');
    }

    const elapsedMs = performance.now() - start;
    const opsPerSec = Math.round((iterations / elapsedMs) * 1000);

    // Matching engine must evaluate at least 1,000 matches per second
    expect(opsPerSec).toBeGreaterThan(1000);
  });

  it('Benchmark 2: Great-Circle Haversine Geolocation Math Throughput', () => {
    const iterations = 50000;
    const start = performance.now();

    for (let i = 0; i < iterations; i++) {
      const dist = calculateGreatCircleDistanceMiles(41.8781, -87.6298, 32.7767, -96.797);
      expect(dist).toBeGreaterThan(750);
    }

    const elapsedMs = performance.now() - start;
    const opsPerSec = Math.round((iterations / elapsedMs) * 1000);

    // Coordinate distance math must process at least 25,000 calculations per second
    expect(opsPerSec).toBeGreaterThan(25000);
  });

  it('Benchmark 3: In-Memory Sliding Window Rate Limiter Throughput', () => {
    resetRateLimitStore();
    const iterations = 10000;
    const start = performance.now();

    for (let i = 0; i < iterations; i++) {
      checkRateLimit(`perf-ip-${i % 100}`, { maxRequests: 50000, windowMs: 60000 });
    }

    const elapsedMs = performance.now() - start;
    const opsPerSec = Math.round((iterations / elapsedMs) * 1000);

    // Rate limiter must handle at least 10,000 checks per second
    expect(opsPerSec).toBeGreaterThan(10000);
  });

  it('Benchmark 4: Cryptographic Session HMAC-SHA256 Token Signing & Verification', () => {
    const iterations = 1000;
    const start = performance.now();

    for (let i = 0; i < iterations; i++) {
      const token = createSessionToken('user-perf-1', 'org-perf-1');
      const verified = verifySessionToken(token);
      expect(verified?.userId).toBe('user-perf-1');
    }

    const elapsedMs = performance.now() - start;
    const opsPerSec = Math.round((iterations / elapsedMs) * 1000);

    // Crypto HMAC signing and verification must exceed 500 cycles per second
    expect(opsPerSec).toBeGreaterThan(500);
  });

  it('Benchmark 5: SHA-256 Two-Step Email Approval Body Hash Throughput', () => {
    const iterations = 5000;
    const body = 'Hello Broker,\n\nWe accept load CHR-99201 at the agreed rate of $2,850.\nBest regards,\nDispatch Team';
    const start = performance.now();

    for (let i = 0; i < iterations; i++) {
      const hash = computeBodyHash(body);
      expect(hash.length).toBe(64);
    }

    const elapsedMs = performance.now() - start;
    const opsPerSec = Math.round((iterations / elapsedMs) * 1000);

    // SHA-256 email body hashing must exceed 2,000 operations per second
    expect(opsPerSec).toBeGreaterThan(2000);
  });

  it('Benchmark 6: Database Read Latency on Indexed Entity Queries', async () => {
    const start = performance.now();
    const orgCount = await prisma.organization.count();
    const elapsedMs = performance.now() - start;

    expect(orgCount).toBeGreaterThanOrEqual(1);
    // Indexed database roundtrip query must complete in under 150ms in local environment
    expect(elapsedMs).toBeLessThan(150);
  });
});
