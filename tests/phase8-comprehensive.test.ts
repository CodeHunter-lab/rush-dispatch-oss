import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { prisma } from '@/lib/prisma';
import { ensureDefaultOrganization } from '@/lib/auth/session';
import {
  encryptTelematicsSecret,
  decryptTelematicsSecret,
  maskSecret,
  getTelematicsProvider,
} from '@/lib/telematics';
import {
  validateCoordinates,
  calculateGreatCircleDistanceMiles,
  isObservationStale,
  ingestGpsObservation,
} from '@/lib/telematics/gps';
import {
  reconcileDriverDutyEvent,
  getDriverReconciledHos,
  ELD_ADVISORY_DISCLAIMER,
} from '@/lib/telematics/hos-reconciliation';
import {
  evaluateTelematicsTruckMatch,
  resolveCityCoordinates,
  TelematicsTruckUnit,
} from '@/lib/matching/telematics-evaluator';
import { evaluateFleetTelematicsAlerts } from '@/lib/telematics/alerts';
import { syncTelematicsConnection } from '@/lib/telematics/sync';
import { GET as locationsGet } from '@/app/api/telematics/locations/route';
import { GET as alertsGet } from '@/app/api/telematics/alerts/route';
import { NextRequest } from 'next/server';

describe('Phase 8 — ELD, Telematics, GPS Fleet Tracking & Dispatch Intelligence', () => {
  let orgAId: string;
  let orgBId: string;
  let truckAId: string;
  let truckBId: string;
  let driverAId: string;
  let connectionAId: string;

  beforeAll(async () => {
    // 1. Ensure authenticated default organization (Org A)
    const defaultAuth = await ensureDefaultOrganization();
    orgAId = defaultAuth.orgId;

    // 2. Ensure secondary organization (Org B) for tenant isolation tests
    let orgB = await prisma.organization.findFirst({ where: { slug: 'apex-freight' } });
    if (!orgB) {
      orgB = await prisma.organization.create({
        data: { name: 'Apex Freight Systems', slug: 'apex-freight' },
      });
    }
    orgBId = orgB.id;

    // 3. Ensure test truck for Org A
    let truckA = await prisma.truck.findFirst({
      where: { organizationId: orgAId, unitNumber: 'T-801' },
    });
    if (!truckA) {
      truckA = await prisma.truck.create({
        data: {
          organizationId: orgAId,
          unitNumber: 'T-801',
          name: 'Unit 801 - Cascadia',
          truckType: 'TRACTOR',
          equipmentType: 'DRY_VAN',
          trailerType: 'DRY_VAN_53',
          payloadCapacityLbs: 45000,
          currentLocationCity: 'Chicago',
          currentLocationState: 'IL',
          homeBaseCity: 'Chicago',
          homeBaseState: 'IL',
          status: 'AVAILABLE',
        },
      });
    }
    truckAId = truckA.id;

    // 4. Ensure test truck for Org B
    let truckB = await prisma.truck.findFirst({
      where: { organizationId: orgBId, unitNumber: 'T-899' },
    });
    if (!truckB) {
      truckB = await prisma.truck.create({
        data: {
          organizationId: orgBId,
          unitNumber: 'T-899',
          name: 'Unit 899 - Apex Secret',
          truckType: 'TRACTOR',
          equipmentType: 'REEFER',
          trailerType: 'REEFER_53',
          payloadCapacityLbs: 42000,
          currentLocationCity: 'Dallas',
          currentLocationState: 'TX',
          homeBaseCity: 'Dallas',
          homeBaseState: 'TX',
          status: 'AVAILABLE',
          lastKnownLatitude: 32.7767,
          lastKnownLongitude: -96.797,
          lastLocationAddress: 'Dallas, TX',
          lastLocationTime: new Date(),
          movementStatus: 'IDLE',
          telematicsSource: 'SIMULATED',
        },
      });
    }
    truckBId = truckB.id;

    // 5. Ensure test driver for Org A
    let driverA = await prisma.driver.findFirst({
      where: { organizationId: orgAId, fullName: 'Hank Schrader' },
    });
    if (!driverA) {
      driverA = await prisma.driver.create({
        data: {
          organizationId: orgAId,
          fullName: 'Hank Schrader',
          phone: '(312) 555-8822',
          homeBase: 'Chicago, IL',
          assignedTruckId: truckAId,
          isAvailable: true,
          hosRuleSet: '70_8',
        },
      });
    }
    driverAId = driverA.id;

    // 6. Ensure connected Mock telematics connection for Org A
    let connA = await prisma.telematicsConnection.findFirst({
      where: { organizationId: orgAId, provider: 'MOCK' },
    });
    if (!connA) {
      connA = await prisma.telematicsConnection.create({
        data: {
          organizationId: orgAId,
          provider: 'MOCK',
          displayName: 'Midwest Fleet Simulator',
          status: 'CONNECTED',
          isMock: true,
          encryptedApiKey: encryptTelematicsSecret('mock-api-key-test-8849'),
          lastSyncAt: new Date(),
        },
      });
    }
    connectionAId = connA.id;

    // Ensure mapping from mock-veh-101 to truckAId
    await prisma.telematicsDeviceMapping.upsert({
      where: { id: `mapping-${truckAId}` },
      update: {},
      create: {
        id: `mapping-${truckAId}`,
        organizationId: orgAId,
        connectionId: connectionAId,
        provider: 'MOCK',
        externalVehicleId: 'mock-veh-101',
        externalDriverId: 'mock-drv-01',
        truckId: truckAId,
        driverId: driverAId,
      },
    });
  });

  afterAll(async () => {
    // Clean up test records
    await prisma.truckGpsObservation.deleteMany({
      where: { organizationId: { in: [orgAId, orgBId] } },
    });
    await prisma.telematicsAlert.deleteMany({
      where: { organizationId: { in: [orgAId, orgBId] } },
    });
  });

  // --------------------------------------------------------------------------
  // 1. Cryptographic Security & Credential Storage
  // --------------------------------------------------------------------------
  describe('8.1: Telematics Cryptographic Security (AES-256-GCM)', () => {
    it('should encrypt and decrypt telematics API keys with authenticated integrity', () => {
      const apiKey = 'fixture-telematics-' + 'b'.repeat(24);
      const encrypted = encryptTelematicsSecret(apiKey);

      expect(encrypted).not.toBe(apiKey);
      expect(encrypted.split(':').length).toBe(3); // iv:ciphertext:authTag

      const decrypted = decryptTelematicsSecret(encrypted);
      expect(decrypted).toBe(apiKey);
    });

    it('should reject tampered ciphertext and prevent forged telematics tokens', () => {
      const secret = 'super-secret-motive-bearer-token';
      const encrypted = encryptTelematicsSecret(secret);
      const [iv, ciphertext, authTag] = encrypted.split(':');

      const tamperedCiphertext =
        ciphertext.substring(0, ciphertext.length - 2) +
        (ciphertext.endsWith('a') ? 'b' : 'a');
      const tampered = `${iv}:${tamperedCiphertext}:${authTag}`;

      expect(() => decryptTelematicsSecret(tampered)).toThrow();
    });

    it('should reject tampered GCM auth tags', () => {
      const secret = 'geotab-session-id-12345';
      const encrypted = encryptTelematicsSecret(secret);
      const [iv, ciphertext, authTag] = encrypted.split(':');

      const tamperedTag =
        authTag.substring(0, authTag.length - 2) + (authTag.endsWith('0') ? '1' : '0');
      const tampered = `${iv}:${ciphertext}:${tamperedTag}`;

      expect(() => decryptTelematicsSecret(tampered)).toThrow();
    });

    it('should safely mask secrets for admin display without exposing raw keys', () => {
      expect(maskSecret('sam_live_secret_1234567890')).toBe('sam_...7890');
      expect(maskSecret('short')).toBe('********');
      expect(maskSecret('')).toBe('');
    });
  });

  // --------------------------------------------------------------------------
  // 2. Telematics Provider Adapters & Scaffolding
  // --------------------------------------------------------------------------
  describe('8.2: Provider Adapters & Explicit Simulation Separation', () => {
    it('should resolve MockTelematicsProvider with explicit isSimulation flag', () => {
      const mock = getTelematicsProvider('MOCK');
      expect(mock.name).toBe('MOCK');
      expect(mock.isSimulation).toBe(true);
      expect(mock.isConfigured({})).toBe(true);
    });

    it('should fetch realistic simulated fleet locations from Mock provider', async () => {
      const mock = getTelematicsProvider('MOCK');
      const result = await mock.fetchVehicleLocations({});

      expect(result.observations.length).toBeGreaterThan(0);
      const first = result.observations[0];
      expect(first.dataSource).toBe('SIMULATED');
      expect(first.latitude).toBeGreaterThan(20);
      expect(first.longitude).toBeLessThan(0);
      expect(validateCoordinates(first.latitude, first.longitude)).toBe(true);
    });

    it('should mark unconfigured live adapters without claiming false live connections', () => {
      const samsara = getTelematicsProvider('SAMSARA');
      expect(samsara.isSimulation).toBe(false);
      expect(samsara.isConfigured({})).toBe(false);

      const motive = getTelematicsProvider('MOTIVE');
      expect(motive.isSimulation).toBe(false);
      expect(motive.isConfigured({})).toBe(false);

      const geotab = getTelematicsProvider('GEOTAB');
      expect(geotab.isSimulation).toBe(false);
      expect(geotab.isConfigured({})).toBe(false);
    });

    it('should reject live data calls on unconfigured providers with clear diagnostics', async () => {
      const samsara = getTelematicsProvider('SAMSARA');
      await expect(samsara.fetchVehicleLocations({})).rejects.toThrow(/unconfigured/i);

      const motive = getTelematicsProvider('MOTIVE');
      await expect(motive.fetchVehicleLocations({})).rejects.toThrow(/unconfigured/i);
    });
  });

  // --------------------------------------------------------------------------
  // 3. GPS Observation Ingestion, Monotonic Protection & Deduplication
  // --------------------------------------------------------------------------
  describe('8.3: GPS Ingestion, Monotonicity & Bounded History', () => {
    it('should reject malformed or out-of-range geographic coordinates', async () => {
      expect(validateCoordinates(95.5, -88.0)).toBe(false); // Lat > 90
      expect(validateCoordinates(41.5, -195.0)).toBe(false); // Lon < -180
      expect(validateCoordinates(NaN, -88.0)).toBe(false);

      await expect(
        ingestGpsObservation({
          organizationId: orgAId,
          truckId: truckAId,
          observation: {
            externalVehicleId: 'test-veh',
            latitude: 105.0, // Invalid
            longitude: -88.0,
            movementState: 'MOVING',
            observationTime: new Date(),
            ingestedAt: new Date(),
            dataSource: 'MANUAL',
          },
        })
      ).rejects.toThrow(/Malformed GPS coordinates/);
    });

    it('should ingest valid GPS observation and update Truck lastKnown position', async () => {
      const now = new Date();
      const result = await ingestGpsObservation({
        organizationId: orgAId,
        truckId: truckAId,
        observation: {
          externalVehicleId: 'mock-veh-101',
          latitude: 41.525,
          longitude: -88.0817,
          speedMph: 62.0,
          headingDegrees: 270,
          movementState: 'MOVING',
          locationCity: 'Joliet',
          locationState: 'IL',
          locationDescription: 'I-80 W Mile Marker 132',
          observationTime: now,
          ingestedAt: now,
          dataSource: 'SIMULATED',
        },
      });

      expect(result.observationId).toBeDefined();
      expect(result.isNewer).toBe(true);
      expect(result.isDuplicate).toBe(false);

      // Verify Truck record was updated
      const updatedTruck = await prisma.truck.findUnique({ where: { id: truckAId } });
      expect(updatedTruck?.lastKnownLatitude).toBe(41.525);
      expect(updatedTruck?.lastKnownLongitude).toBe(-88.0817);
      expect(updatedTruck?.movementStatus).toBe('MOVING');
      expect(updatedTruck?.lastLocationAddress).toBe('I-80 W Mile Marker 132');
    });

    it('should enforce monotonic timestamp protection (older observations do not overwrite newer)', async () => {
      const olderTime = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2 hours ago

      const result = await ingestGpsObservation({
        organizationId: orgAId,
        truckId: truckAId,
        observation: {
          externalVehicleId: 'mock-veh-101',
          latitude: 39.0, // St. Louis
          longitude: -90.0,
          speedMph: 0,
          movementState: 'STOPPED',
          locationCity: 'St. Louis',
          locationState: 'MO',
          observationTime: olderTime,
          ingestedAt: new Date(),
          dataSource: 'SIMULATED',
        },
      });

      expect(result.isNewer).toBe(false);

      // Verify Truck record retained newer Joliet position
      const truck = await prisma.truck.findUnique({ where: { id: truckAId } });
      expect(truck?.lastKnownLatitude).toBe(41.525); // Still Joliet
      expect(truck?.lastLocationAddress).toBe('I-80 W Mile Marker 132');
    });

    it('should deduplicate exact duplicate observations without error', async () => {
      const time = new Date('2026-10-19T10:00:00Z');

      const res1 = await ingestGpsObservation({
        organizationId: orgAId,
        truckId: truckAId,
        observation: {
          externalVehicleId: 'mock-veh-101',
          latitude: 41.525,
          longitude: -88.0817,
          movementState: 'MOVING',
          observationTime: time,
          ingestedAt: new Date(),
          dataSource: 'SIMULATED',
        },
      });

      const res2 = await ingestGpsObservation({
        organizationId: orgAId,
        truckId: truckAId,
        observation: {
          externalVehicleId: 'mock-veh-101',
          latitude: 41.525,
          longitude: -88.0817,
          movementState: 'MOVING',
          observationTime: time,
          ingestedAt: new Date(),
          dataSource: 'SIMULATED',
        },
      });

      expect(res1.isDuplicate).toBe(false);
      expect(res2.isDuplicate).toBe(true);
      expect(res1.observationId).toBe(res2.observationId);
    });

    it('should detect stale observations older than 30 minutes', () => {
      const recent = new Date(Date.now() - 5 * 60 * 1000); // 5 min ago
      const stale = new Date(Date.now() - 40 * 60 * 1000); // 40 min ago

      expect(isObservationStale(recent)).toBe(false);
      expect(isObservationStale(stale)).toBe(true);
    });
  });

  // --------------------------------------------------------------------------
  // 4. ELD & HOS Duty Event Reconciliation
  // --------------------------------------------------------------------------
  describe('8.4: ELD & HOS Reconciliation Engine', () => {
    it('should ingest provider duty event without overwriting manual logs', async () => {
      const eventTime = new Date();

      const result = await reconcileDriverDutyEvent({
        organizationId: orgAId,
        driverId: driverAId,
        connectionId: connectionAId,
        dutyEvent: {
          externalDriverId: 'mock-drv-01',
          status: 'DRIVING',
          startTime: eventTime,
          dataSource: 'SIMULATED',
          externalEventId: `test-event-${Date.now()}`,
          remarks: 'En route to shipper dock',
        },
      });

      expect(result.created).toBe(true);
      expect(result.logId).toBeDefined();

      // Verify Duty Log record in database
      const log = await prisma.driverDutyLog.findUnique({ where: { id: result.logId } });
      expect(log?.status).toBe('DRIVING');
      expect(log?.dataSource).toBe('SIMULATED');
    });

    it('should detect conflicting provider and manual logs and generate an alert', async () => {
      const conflictTime = new Date();

      // Create a manual log indicating SLEEPER_BERTH
      await prisma.driverDutyLog.create({
        data: {
          organizationId: orgAId,
          driverId: driverAId,
          status: 'SLEEPER_BERTH',
          startTime: conflictTime,
          isManualEntry: true,
          dataSource: 'MANUAL',
        },
      });

      // Provider reports DRIVING during the same window
      const result = await reconcileDriverDutyEvent({
        organizationId: orgAId,
        driverId: driverAId,
        dutyEvent: {
          externalDriverId: 'mock-drv-01',
          status: 'DRIVING',
          startTime: conflictTime,
          dataSource: 'PROVIDER_REPORTED',
          externalEventId: `conflict-evt-${Date.now()}`,
        },
      });

      expect(result.conflictDetected).toBe(true);

      // Verify conflict alert was created
      const alert = await prisma.telematicsAlert.findFirst({
        where: {
          organizationId: orgAId,
          driverId: driverAId,
          alertType: 'HOS_WARNING',
        },
      });
      expect(alert).not.toBeNull();
      expect(alert?.title).toContain('HOS Conflict');
    });

    it('should calculate reconciled HOS with explicit disclaimer', async () => {
      const summary = await getDriverReconciledHos({
        driverId: driverAId,
        organizationId: orgAId,
      });

      expect(summary.driverId).toBe(driverAId);
      expect(summary.clocks.drivingHoursRemaining).toBeDefined();
      expect(summary.disclaimer).toBe(ELD_ADVISORY_DISCLAIMER);
    });
  });

  // --------------------------------------------------------------------------
  // 5. Location-Aware Dispatch Intelligence & Haversine Distance
  // --------------------------------------------------------------------------
  describe('8.5: Location-Aware Dispatch Matching & Great-Circle Calculations', () => {
    it('should accurately calculate Great-Circle distance (Haversine formula)', () => {
      // Chicago (41.8781, -87.6298) to Dallas (32.7767, -96.7970)
      const distance = calculateGreatCircleDistanceMiles(41.8781, -87.6298, 32.7767, -96.797);
      // Great circle distance is ~800-810 miles
      expect(distance).toBeGreaterThan(790);
      expect(distance).toBeLessThan(820);
    });

    it('should resolve standard freight center coordinates', () => {
      const coord = resolveCityCoordinates('Dallas, TX');
      expect(coord).not.toBeNull();
      expect(coord?.lat).toBe(32.7767);
      expect(coord?.lon).toBe(-96.797);
    });

    it('should reward low straight-line deadhead in truck matching', () => {
      const truck = {
        id: truckAId,
        unitNumber: 'T-801',
        name: 'Unit 801',
        equipmentType: 'DRY_VAN',
        payloadCapacityLbs: 45000,
        currentLocationCity: 'Joliet',
        currentLocationState: 'IL',
        status: 'AVAILABLE',
        maxDeadheadMiles: 150,
        fuelMpg: 6.5,
        driverCostPerMile: 0.65,
        maintenanceCostPerMile: 0.2,
        insuranceCostPerMile: 0.18,
        lastKnownLatitude: 41.525, // Joliet, IL (35 miles from Chicago)
        lastKnownLongitude: -88.0817,
        lastLocationTime: new Date(),
        telematicsSource: 'SIMULATED',
      };

      const load = {
        id: 'load-chi-dal',
        refNumber: 'CHR-991122',
        originCity: 'Chicago',
        originState: 'IL',
        destinationCity: 'Dallas',
        destinationState: 'TX',
        equipmentRequired: 'DRY_VAN',
        weightLbs: 40000,
        loadedMiles: 920,
        offeredRate: 2800,
        status: 'UNDER_REVIEW',
      };

      const match = evaluateTelematicsTruckMatch({ truck: truck as any, load: load as any });

      expect(match.hasGpsLocation).toBe(true);
      expect(match.gpsFreshness).toBe('FRESH');
      expect(match.deadheadEstimateProvenance).toBe('GEOGRAPHIC_ESTIMATE');
      expect(match.estimatedStraightLineDeadheadMiles).toBeLessThan(50);
      expect(match.telematicsScore).toBeGreaterThan(85); // High match score due to low deadhead
    });

    it('should strictly block incompatible equipment regardless of close proximity', () => {
      const reeferTruck = {
        id: 'truck-reefer-1',
        unitNumber: 'T-REEFER',
        name: 'Reefer Unit',
        equipmentType: 'REEFER',
        payloadCapacityLbs: 42000,
        currentLocationCity: 'Chicago',
        currentLocationState: 'IL',
        status: 'AVAILABLE',
        maxDeadheadMiles: 150,
        fuelMpg: 6.0,
        driverCostPerMile: 0.65,
        maintenanceCostPerMile: 0.2,
        insuranceCostPerMile: 0.18,
        lastKnownLatitude: 41.8781, // Exact Chicago coordinates (0 miles deadhead)
        lastKnownLongitude: -87.6298,
        lastLocationTime: new Date(),
      };

      const flatbedLoad = {
        id: 'load-flatbed',
        refNumber: 'FLAT-1122',
        originCity: 'Chicago',
        originState: 'IL',
        destinationCity: 'Detroit',
        destinationState: 'MI',
        equipmentRequired: 'FLATBED', // Blocked
        weightLbs: 38000,
        loadedMiles: 280,
        offeredRate: 1100,
        status: 'UNDER_REVIEW',
      };

      const match = evaluateTelematicsTruckMatch({ truck: reeferTruck as any, load: flatbedLoad as any });

      expect(match.status).toBe('BLOCKED');
      expect(match.blockers.some((b) => b.includes('Equipment blocker'))).toBe(true);
    });
  });

  // --------------------------------------------------------------------------
  // 6. Fleet Telematics Alerts & Outage Detection
  // --------------------------------------------------------------------------
  describe('8.6: Telematics Fleet Alerts', () => {
    it('should generate alerts for stale GPS on in-transit trucks', async () => {
      // Mark truckA as IN_TRANSIT with a 2-hour stale GPS timestamp
      await prisma.truck.update({
        where: { id: truckAId },
        data: {
          status: 'IN_TRANSIT',
          lastLocationTime: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2 hours ago
        },
      });

      const { activeCount } = await evaluateFleetTelematicsAlerts(orgAId);
      expect(activeCount).toBeGreaterThan(0);

      const alert = await prisma.telematicsAlert.findFirst({
        where: { organizationId: orgAId, truckId: truckAId, alertType: 'STALE_GPS' },
      });

      expect(alert).not.toBeNull();
      expect(alert?.severity).toBe('MEDIUM');
    });

    it('should deduplicate alerts to prevent alert fatigue', async () => {
      // Running evaluation second time should not duplicate existing active alert
      const firstScan = await evaluateFleetTelematicsAlerts(orgAId);
      const secondScan = await evaluateFleetTelematicsAlerts(orgAId);

      expect(secondScan.newAlertsCount).toBe(0);
    });
  });

  // --------------------------------------------------------------------------
  // 7. Multi-Tenant Organization Boundary Isolation
  // --------------------------------------------------------------------------
  describe('8.7: Multi-Tenant Telematics Isolation', () => {
    it('GET /api/telematics/locations should strictly isolate trucks by organization', async () => {
      // Query as authenticated Org A
      const req = new NextRequest('http://localhost:3000/api/telematics/locations');
      const res = await locationsGet(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.locations).toBeDefined();

      // Org A should see Truck A
      const hasTruckA = json.locations.some((l: any) => l.truckId === truckAId);
      expect(hasTruckA).toBe(true);

      // Org A must NEVER see Org B's truck
      const leakedTruckB = json.locations.some((l: any) => l.truckId === truckBId);
      expect(leakedTruckB).toBe(false);
    });

    it('GET /api/telematics/alerts should never leak foreign organization alerts', async () => {
      // Create an alert under Org B
      const orgBAlert = await prisma.telematicsAlert.create({
        data: {
          organizationId: orgBId,
          truckId: truckBId,
          alertType: 'LOST_CONNECTION',
          severity: 'HIGH',
          title: 'Secret Org B Connection Outage',
          message: 'Confidential alert for Apex Freight only.',
          status: 'ACTIVE',
        },
      });

      try {
        const req = new NextRequest('http://localhost:3000/api/telematics/alerts');
        const res = await alertsGet(req);
        const json = await res.json();

        // Org A request must NOT contain Org B's alert
        const leaked = json.alerts.some((a: any) => a.id === orgBAlert.id);
        expect(leaked).toBe(false);
      } finally {
        await prisma.telematicsAlert.delete({ where: { id: orgBAlert.id } });
      }
    });
  });
});
