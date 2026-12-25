import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '../lib/prisma';
import { hashPassword, createSessionToken, getCurrentSession, getAuthorizedOrgId } from '../lib/auth/session';
import { checkRateLimit, resetRateLimitStore } from '../lib/security/rate-limit';

// Import route handlers under test
import { GET as getTruck, PUT as putTruck, DELETE as deleteTruck } from '../app/api/trucks/[id]/route';
import { GET as getDriver } from '../app/api/drivers/[id]/route';
import { GET as getLoad, PUT as putLoad, DELETE as deleteLoad } from '../app/api/loads/[id]/route';
import { POST as assignLoad } from '../app/api/loads/[id]/assign/route';
import { POST as statusLoad } from '../app/api/loads/[id]/status/route';
import { GET as getDocument, PUT as putDocument } from '../app/api/documents/[id]/route';
import { GET as getContact } from '../app/api/contacts/[id]/route';
import { GET as getTask, PUT as putTask } from '../app/api/tasks/[id]/route';
import { POST as loginRoute } from '../app/api/auth/login/route';

describe('Phase 13.5 — Multi-Tenant API Route Isolation & Authorization Hardening', () => {
  let orgAlphaId: string;
  let orgBetaId: string;
  let userAlphaId: string;
  let userBetaId: string;
  let tokenAlpha: string;
  let tokenBeta: string;

  // Org Alpha Entities
  let truckAlphaId: string;
  let driverAlphaId: string;
  let loadAlphaId: string;
  let documentAlphaId: string;
  let contactAlphaId: string;
  let taskAlphaId: string;

  // Org Beta Entities
  let truckBetaId: string;
  let driverBetaId: string;
  let loadBetaId: string;

  beforeAll(async () => {
    resetRateLimitStore();
    const timestamp = Date.now();

    // 1. Create Organization Alpha (Carrier Alpha)
    const orgAlpha = await prisma.organization.create({
      data: {
        name: `Carrier Alpha Logistics ${timestamp}`,
        slug: `alpha-carrier-${timestamp}`,
        dotNumber: `USDOT-A${timestamp.toString().slice(-5)}`,
        email: `dispatch@alpha-${timestamp}.test`,
      },
    });
    orgAlphaId = orgAlpha.id;

    // 2. Create Organization Beta (Carrier Beta)
    const orgBeta = await prisma.organization.create({
      data: {
        name: `Carrier Beta Freight ${timestamp}`,
        slug: `beta-carrier-${timestamp}`,
        dotNumber: `USDOT-B${timestamp.toString().slice(-5)}`,
        email: `dispatch@beta-${timestamp}.test`,
      },
    });
    orgBetaId = orgBeta.id;

    // 3. Create User Alpha (belongs to Org Alpha)
    const userAlpha = await prisma.user.create({
      data: {
        email: `lead.dispatcher@alpha-${timestamp}.test`,
        name: 'Lead Dispatcher Alpha',
        passwordHash: hashPassword('AlphaSecurePass2026!'),
        role: 'DISPATCHER',
        memberships: {
          create: {
            organizationId: orgAlphaId,
            role: 'ADMIN',
          },
        },
      },
    });
    userAlphaId = userAlpha.id;

    // 4. Create User Beta (belongs to Org Beta)
    const userBeta = await prisma.user.create({
      data: {
        email: `dispatcher.bob@beta-${timestamp}.test`,
        name: 'Dispatcher Bob Beta',
        passwordHash: hashPassword('BetaSecurePass2026!'),
        role: 'DISPATCHER',
        memberships: {
          create: {
            organizationId: orgBetaId,
            role: 'ADMIN',
          },
        },
      },
    });
    userBetaId = userBeta.id;

    // 5. Generate signed session tokens
    tokenAlpha = createSessionToken(userAlphaId, orgAlphaId);
    tokenBeta = createSessionToken(userBetaId, orgBetaId);

    // 6. Provision Alpha Fleet & Operational Records
    const truckAlpha = await prisma.truck.create({
      data: {
        organizationId: orgAlphaId,
        unitNumber: 'A-101',
        name: 'Freightliner Cascadia A1',
        truckType: 'SEMI_TRUCK',
        trailerType: 'DRY_VAN',
        equipmentType: 'DRY_VAN',
        payloadCapacityLbs: 45000,
        currentLocationCity: 'Chicago',
        currentLocationState: 'IL',
        homeBaseCity: 'Chicago',
        homeBaseState: 'IL',
        status: 'AVAILABLE',
      },
    });
    truckAlphaId = truckAlpha.id;

    const driverAlpha = await prisma.driver.create({
      data: {
        organizationId: orgAlphaId,
        fullName: 'Alex Vance Alpha',
        phone: '555-0101',
        homeBase: 'Chicago, IL',
        isAvailable: true,
      },
    });
    driverAlphaId = driverAlpha.id;

    const loadAlpha = await prisma.load.create({
      data: {
        organizationId: orgAlphaId,
        refNumber: `CHR-A-${timestamp}`,
        brokerName: 'TQL Logistics',
        brokerageCompany: 'Total Quality Logistics',
        rawListingText: 'Dry Van load Chicago IL to Dallas TX',
        originCity: 'Chicago',
        originState: 'IL',
        destinationCity: 'Dallas',
        destinationState: 'TX',
        pickupDate: '2026-11-01',
        deliveryDate: '2026-11-03',
        equipmentRequired: 'DRY_VAN',
        commodity: 'Packaged Goods',
        weightLbs: 38000,
        loadedMiles: 920,
        offeredRate: 2750,
        status: 'UNDER_REVIEW',
      },
    });
    loadAlphaId = loadAlpha.id;

    const documentAlpha = await prisma.document.create({
      data: {
        organizationId: orgAlphaId,
        title: 'Rate Confirmation Alpha',
        category: 'RATE_CON',
        fileName: 'RateCon_A_101.pdf',
        fileUrl: `/documents/alpha/${timestamp}_ratecon.pdf`,
        fileSize: 184000,
        mimeType: 'application/pdf',
        loadId: loadAlphaId,
      },
    });
    documentAlphaId = documentAlpha.id;

    const contactAlpha = await prisma.contact.create({
      data: {
        organizationId: orgAlphaId,
        name: 'Brad Peters',
        company: 'Echo Global Logistics',
        role: 'Broker',
        email: 'bpeters@echo.test',
        phone: '555-0199',
      },
    });
    contactAlphaId = contactAlpha.id;

    const taskAlpha = await prisma.task.create({
      data: {
        organizationId: orgAlphaId,
        title: 'Confirm pick-up time with shipper',
        priority: 'HIGH',
        status: 'PENDING',
        dueAt: new Date(Date.now() + 86400000),
        relatedLoadId: loadAlphaId,
      },
    });
    taskAlphaId = taskAlpha.id;

    // 7. Provision Beta Fleet
    const truckBeta = await prisma.truck.create({
      data: {
        organizationId: orgBetaId,
        unitNumber: 'B-201',
        name: 'Kenworth T680 B2',
        truckType: 'SEMI_TRUCK',
        trailerType: 'REEFER',
        equipmentType: 'REEFER',
        payloadCapacityLbs: 43000,
        currentLocationCity: 'Atlanta',
        currentLocationState: 'GA',
        homeBaseCity: 'Atlanta',
        homeBaseState: 'GA',
        status: 'AVAILABLE',
      },
    });
    truckBetaId = truckBeta.id;

    const driverBeta = await prisma.driver.create({
      data: {
        organizationId: orgBetaId,
        fullName: 'Bob Roberts Beta',
        phone: '555-0202',
        homeBase: 'Atlanta, GA',
        isAvailable: true,
      },
    });
    driverBetaId = driverBeta.id;

    const loadBeta = await prisma.load.create({
      data: {
        organizationId: orgBetaId,
        refNumber: `CHR-B-${timestamp}`,
        brokerName: 'C.H. Robinson',
        brokerageCompany: 'C.H. Robinson Worldwide',
        rawListingText: 'Reefer load Atlanta GA to Orlando FL',
        originCity: 'Atlanta',
        originState: 'GA',
        destinationCity: 'Orlando',
        destinationState: 'FL',
        pickupDate: '2026-11-02',
        deliveryDate: '2026-11-03',
        equipmentRequired: 'REEFER',
        commodity: 'Produce',
        weightLbs: 40000,
        loadedMiles: 440,
        offeredRate: 1400,
        status: 'UNDER_REVIEW',
      },
    });
    loadBetaId = loadBeta.id;
  });

  afterAll(async () => {
    // Cleanup disposable test organizations and cascaded records
    try {
      if (orgAlphaId) {
        await prisma.organization.delete({ where: { id: orgAlphaId } });
      }
      if (orgBetaId) {
        await prisma.organization.delete({ where: { id: orgBetaId } });
      }
      if (userAlphaId) {
        await prisma.user.delete({ where: { id: userAlphaId } });
      }
      if (userBetaId) {
        await prisma.user.delete({ where: { id: userBetaId } });
      }
    } catch {
      // Ignore cleanup errors on shutdown
    }
    resetRateLimitStore();
  });

  // Helper to build simulated NextRequest with cookie
  function createAuthedRequest(url: string, method = 'GET', token?: string, body?: any): NextRequest {
    const headers: Record<string, string> = {
      'host': 'localhost:3000',
      'origin': 'http://localhost:3000',
    };
    if (token) {
      headers['cookie'] = `rush_session=${token}`;
    }
    const init: any = { method, headers };
    if (body) {
      init.body = JSON.stringify(body);
      headers['content-type'] = 'application/json';
    }
    return new NextRequest(new URL(url, 'http://localhost:3000'), init);
  }

  // ============================================================================
  // 1. Session Token Validation & Forged Membership Defense
  // ============================================================================
  describe('1. Session Token Integrity & Forged Tenant Rejection', () => {
    it('should correctly authenticate User Alpha to Organization Alpha', async () => {
      const req = createAuthedRequest('/api/auth/session', 'GET', tokenAlpha);
      const session = await getCurrentSession(req);
      expect(session.userId).toBe(userAlphaId);
      expect(session.organizationId).toBe(orgAlphaId);
    });

    it('should correctly authenticate User Beta to Organization Beta', async () => {
      const req = createAuthedRequest('/api/auth/session', 'GET', tokenBeta);
      const session = await getCurrentSession(req);
      expect(session.userId).toBe(userBetaId);
      expect(session.organizationId).toBe(orgBetaId);
    });

    it('should REJECT a forged token claiming unauthorized organization membership', async () => {
      // Attacker signs a token claiming User Beta belongs to Organization Alpha
      const forgedToken = createSessionToken(userBetaId, orgAlphaId);
      const req = createAuthedRequest('/api/auth/session', 'GET', forgedToken);

      await expect(getCurrentSession(req)).rejects.toThrow(/Forbidden/);
    });

    it('should REJECT a tampered session token with invalid cryptographic signature', async () => {
      const tamperedToken = `${tokenAlpha.slice(0, -6)}XYZ123`;
      const req = createAuthedRequest('/api/auth/session', 'GET', tamperedToken);

      await expect(getCurrentSession(req)).rejects.toThrow(/Unauthorized/);
    });
  });

  // ============================================================================
  // 2. Cross-Tenant Fleet & Driver Isolation
  // ============================================================================
  describe('2. Fleet & Driver API Isolation', () => {
    it('User Beta must receive 404 when querying Org Alpha truck by ID', async () => {
      const req = createAuthedRequest(`/api/trucks/${truckAlphaId}`, 'GET', tokenBeta);
      const res = await getTruck(req, { params: { id: truckAlphaId } });
      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.error).toMatch(/Truck not found/i);
    });

    it('User Beta must receive 404 when attempting to mutate Org Alpha truck', async () => {
      const req = createAuthedRequest(`/api/trucks/${truckAlphaId}`, 'PUT', tokenBeta, {
        name: 'Hacked Truck Name',
        status: 'UNAVAILABLE',
      });
      const res = await putTruck(req, { params: { id: truckAlphaId } });
      expect(res.status).toBe(404);

      // Verify truck was not altered in database
      const truck = await prisma.truck.findUniqueOrThrow({ where: { id: truckAlphaId } });
      expect(truck.name).toBe('Freightliner Cascadia A1');
    });

    it('User Beta must receive 404 when attempting to delete Org Alpha truck', async () => {
      const req = createAuthedRequest(`/api/trucks/${truckAlphaId}`, 'DELETE', tokenBeta);
      const res = await deleteTruck(req, { params: { id: truckAlphaId } });
      expect(res.status).toBe(404);

      // Verify truck still exists in database
      const truck = await prisma.truck.findUnique({ where: { id: truckAlphaId } });
      expect(truck).not.toBeNull();
    });

    it('User Beta must receive 404 when querying Org Alpha driver by ID', async () => {
      const req = createAuthedRequest(`/api/drivers/${driverAlphaId}`, 'GET', tokenBeta);
      const res = await getDriver(req, { params: { id: driverAlphaId } });
      expect(res.status).toBe(404);
    });
  });

  // ============================================================================
  // 3. Cross-Tenant Load & Dispatch Board Isolation
  // ============================================================================
  describe('3. Load & Dispatch Board Isolation', () => {
    it('User Beta must receive 404 when querying Org Alpha load by ID', async () => {
      const req = createAuthedRequest(`/api/loads/${loadAlphaId}`, 'GET', tokenBeta);
      const res = await getLoad(req, { params: { id: loadAlphaId } });
      expect(res.status).toBe(404);
    });

    it('User Beta must receive 404 when attempting to update Org Alpha load', async () => {
      const req = createAuthedRequest(`/api/loads/${loadAlphaId}`, 'PUT', tokenBeta, {
        offeredRate: 99999,
      });
      const res = await putLoad(req, { params: { id: loadAlphaId } });
      expect(res.status).toBe(404);

      const load = await prisma.load.findUniqueOrThrow({ where: { id: loadAlphaId } });
      expect(load.offeredRate).toBe(2750);
    });

    it('User Beta must receive 404 when attempting to transition Org Alpha load status', async () => {
      const req = createAuthedRequest(`/api/loads/${loadAlphaId}/status`, 'POST', tokenBeta, {
        status: 'CANCELLED_TONU',
      });
      const res = await statusLoad(req, { params: { id: loadAlphaId } });
      expect(res.status).toBe(404);

      const load = await prisma.load.findUniqueOrThrow({ where: { id: loadAlphaId } });
      expect(load.status).toBe('UNDER_REVIEW');
    });

    it('User Beta must receive 404 when attempting to assign Org Alpha load', async () => {
      const req = createAuthedRequest(`/api/loads/${loadAlphaId}/assign`, 'POST', tokenBeta, {
        truckId: truckBetaId,
      });
      const res = await assignLoad(req, { params: { id: loadAlphaId } });
      expect(res.status).toBe(404);
    });

    it('User Alpha cannot assign an Org Beta truck to Org Alpha load', async () => {
      const req = createAuthedRequest(`/api/loads/${loadAlphaId}/assign`, 'POST', tokenAlpha, {
        truckId: truckBetaId, // Belongs to Org Beta
      });
      const res = await assignLoad(req, { params: { id: loadAlphaId } });
      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.error).toMatch(/Selected truck not found/i);
    });

    it('User Beta must receive 404 when attempting to delete Org Alpha load', async () => {
      const req = createAuthedRequest(`/api/loads/${loadAlphaId}`, 'DELETE', tokenBeta);
      const res = await deleteLoad(req, { params: { id: loadAlphaId } });
      expect(res.status).toBe(404);

      const load = await prisma.load.findUnique({ where: { id: loadAlphaId } });
      expect(load).not.toBeNull();
    });
  });

  // ============================================================================
  // 4. Cross-Tenant Documents, Contacts & Tasks Isolation
  // ============================================================================
  describe('4. Documents, Contacts & Tasks Isolation', () => {
    it('User Beta must receive 404 when querying Org Alpha document by ID', async () => {
      const req = createAuthedRequest(`/api/documents/${documentAlphaId}`, 'GET', tokenBeta);
      const res = await getDocument(req, { params: { id: documentAlphaId } });
      expect(res.status).toBe(404);
    });

    it('User Beta must receive 404 when mutating Org Alpha document', async () => {
      const req = createAuthedRequest(`/api/documents/${documentAlphaId}`, 'PUT', tokenBeta, {
        title: 'Tampered Title',
      });
      const res = await putDocument(req, { params: { id: documentAlphaId } });
      expect(res.status).toBe(404);
    });

    it('User Beta must receive 404 when querying Org Alpha contact by ID', async () => {
      const req = createAuthedRequest(`/api/contacts/${contactAlphaId}`, 'GET', tokenBeta);
      const res = await getContact(req, { params: { id: contactAlphaId } });
      expect(res.status).toBe(404);
    });

    it('User Beta must receive 404 when querying Org Alpha task by ID', async () => {
      const req = createAuthedRequest(`/api/tasks/${taskAlphaId}`, 'GET', tokenBeta);
      const res = await getTask(req, { params: { id: taskAlphaId } });
      expect(res.status).toBe(404);
    });
  });

  // ============================================================================
  // 5. Brute-Force Rate Limiting & Denial-of-Service Defense
  // ============================================================================
  describe('5. Rate Limiting Protection on Sensitive Auth Endpoints', () => {
    it('should allow initial login attempts and throttle after threshold', async () => {
      resetRateLimitStore();

      // Send 10 login requests (allowed threshold)
      for (let i = 0; i < 10; i++) {
        const req = createAuthedRequest('/api/auth/login', 'POST', undefined, {
          email: 'wrong@rushdispatch.test',
          password: 'WrongPassword!',
        });
        const res = await loginRoute(req);
        // Should either be 401 (wrong password) or 400 (validation)
        expect(res.status).toBe(401);
      }

      // 11th request must receive HTTP 429 Too Many Requests
      const throttledReq = createAuthedRequest('/api/auth/login', 'POST', undefined, {
        email: 'wrong@rushdispatch.test',
        password: 'WrongPassword!',
      });
      const throttledRes = await loginRoute(throttledReq);
      expect(throttledRes.status).toBe(429);
      expect(throttledRes.headers.get('Retry-After')).toBeDefined();
      const body = await throttledRes.json();
      expect(body.error).toMatch(/Too many requests/i);
    });
  });
});
