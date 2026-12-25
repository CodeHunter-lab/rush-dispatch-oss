import { describe, it, expect, beforeEach } from 'vitest';
import { validateCoordinates, calculateGreatCircleDistanceMiles, isObservationStale } from '../lib/telematics/gps';
import { SamsaraProvider } from '../lib/telematics/providers/samsara';
import { MotiveProvider } from '../lib/telematics/providers/motive';
import { GeotabProvider } from '../lib/telematics/providers/geotab';
import { MockTelematicsProvider } from '../lib/telematics/providers/mock';

describe('Phase 12.7 — Telematics, GPS Providers & Geolocation Architecture Tests', () => {
  describe('Geographic Coordinate Validation', () => {
    it('should validate valid latitude and longitude coordinates', () => {
      expect(validateCoordinates(41.8781, -87.6298)).toBe(true); // Chicago, IL
      expect(validateCoordinates(32.7767, -96.797)).toBe(true); // Dallas, TX
      expect(validateCoordinates(0, 0)).toBe(true);
      expect(validateCoordinates(-90, -180)).toBe(true);
      expect(validateCoordinates(90, 180)).toBe(true);
    });

    it('should reject out-of-range latitude or longitude', () => {
      expect(validateCoordinates(91.5, -80.0)).toBe(false);
      expect(validateCoordinates(-95.0, 50.0)).toBe(false);
      expect(validateCoordinates(40.0, 185.0)).toBe(false);
      expect(validateCoordinates(40.0, -185.0)).toBe(false);
    });

    it('should reject non-numeric and NaN coordinates safely', () => {
      expect(validateCoordinates(NaN, -87.0)).toBe(false);
      expect(validateCoordinates(41.0, NaN)).toBe(false);
      expect(validateCoordinates('41.0' as any, -87.0)).toBe(false);
      expect(validateCoordinates(null as any, undefined as any)).toBe(false);
    });
  });

  describe('Great-Circle (Haversine) Distance Estimation', () => {
    it('should calculate accurate straight-line statute miles', () => {
      // Chicago (41.8781, -87.6298) to Dallas (32.7767, -96.7970) ~ 795 miles straight-line
      const dist = calculateGreatCircleDistanceMiles(41.8781, -87.6298, 32.7767, -96.797);
      expect(dist).toBeGreaterThan(780);
      expect(dist).toBeLessThan(820);
    });

    it('should return 0 miles for identical origin and destination coordinates', () => {
      const dist = calculateGreatCircleDistanceMiles(40.7128, -74.006, 40.7128, -74.006);
      expect(dist).toBe(0);
    });

    it('should return 0 for invalid coordinate inputs without throwing errors', () => {
      expect(calculateGreatCircleDistanceMiles(999, 999, 40, -74)).toBe(0);
    });
  });

  describe('Stale GPS Detection', () => {
    it('should identify observations older than 30 minutes as stale', () => {
      const now = Date.now();
      const freshTime = new Date(now - 10 * 60 * 1000); // 10 minutes ago
      const staleTime = new Date(now - 35 * 60 * 1000); // 35 minutes ago

      expect(isObservationStale(freshTime)).toBe(false);
      expect(isObservationStale(staleTime)).toBe(true);
    });
  });

  describe('Samsara Provider Adapter Contract', () => {
    it('should fail connection test when credentials are missing', async () => {
      const adapter = new SamsaraProvider();
      expect(adapter.isConfigured({})).toBe(false);

      const result = await adapter.testConnection({});
      expect(result.success).toBe(false);
      expect(result.message).toContain('incomplete');
    });

    it('should reject unconfigured fleet mapping requests with explicit error', async () => {
      const adapter = new SamsaraProvider();
      await expect(adapter.fetchFleetMappings({})).rejects.toThrow(/unconfigured/i);
    });
  });

  describe('Motive Provider Adapter Contract', () => {
    it('should fail connection test when credentials are missing', async () => {
      const adapter = new MotiveProvider();
      expect(adapter.isConfigured({})).toBe(false);

      const result = await adapter.testConnection({});
      expect(result.success).toBe(false);
      expect(result.message).toContain('incomplete');
    });

    it('should reject unconfigured vehicle location requests', async () => {
      const adapter = new MotiveProvider();
      await expect(adapter.fetchVehicleLocations({})).rejects.toThrow(/unconfigured/i);
    });
  });

  describe('Geotab Provider Adapter Contract', () => {
    it('should fail connection test when database name or session token is missing', async () => {
      const adapter = new GeotabProvider();
      expect(adapter.isConfigured({})).toBe(false);

      const result = await adapter.testConnection({});
      expect(result.success).toBe(false);
      expect(result.message).toContain('incomplete');
    });
  });

  describe('Mock Telematics Simulation Engine', () => {
    it('should generate valid continental US fleet observations with realistic movement', async () => {
      const mockAdapter = new MockTelematicsProvider();
      expect(mockAdapter.isConfigured({})).toBe(true);
      expect(mockAdapter.isSimulation).toBe(true);

      const locResult = await mockAdapter.fetchVehicleLocations({});
      expect(locResult.observations.length).toBeGreaterThanOrEqual(3);

      for (const obs of locResult.observations) {
        expect(validateCoordinates(obs.latitude, obs.longitude)).toBe(true);
        expect(obs.dataSource).toBe('SIMULATED');
        expect(['MOVING', 'IDLE', 'STOPPED']).toContain(obs.movementState);
      }
    });

    it('should simulate driver duty logs for Hours of Service reconciliation', async () => {
      const mockAdapter = new MockTelematicsProvider();
      const dutyResult = await mockAdapter.fetchDriverDutyStatuses({});
      expect(dutyResult.dutyEvents.length).toBeGreaterThanOrEqual(2);

      for (const d of dutyResult.dutyEvents) {
        expect(['DRIVING', 'ON_DUTY_NOT_DRIVING', 'OFF_DUTY', 'SLEEPER_BERTH']).toContain(d.status);
        expect(d.dataSource).toBe('SIMULATED');
      }
    });
  });
});
