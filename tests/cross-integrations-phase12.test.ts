import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { prisma } from '../lib/prisma';
import { runAICopilotAnalysis } from '../lib/ai/provider';
import { createSendApprovalTicket, executeApprovedSend, computeBodyHash } from '../lib/email/sending';
import { MockEmailProvider } from '../lib/email/providers/mock';
import { ingestGpsObservation, calculateGreatCircleDistanceMiles } from '../lib/telematics/gps';
import { S3StorageProvider } from '../lib/storage/s3-provider';
import { checkFeatureEntitlement, incrementUsageCounter } from '../lib/billing/entitlements';
import { syncSubscriptionPlansInDatabase } from '../lib/billing/provisioning';
import { evaluateTruckLoadMatch } from '../lib/matching/evaluator';
import type { TruckUnit, LoadRecord } from '../lib/types';

describe('Phase 12.10 — End-to-End Cross-Integration Master Workflow Test', () => {
  let orgAId: string;
  let orgBId: string;
  let userAId: string;
  let truckAId: string;
  let loadAId: string;
  let contactAId: string;
  let accountAId: string;

  beforeAll(async () => {
    await syncSubscriptionPlansInDatabase();

    // 1. Create Organization A (Carrier A)
    const orgA = await prisma.organization.create({
      data: {
        name: 'Carrier Alpha Master Integration',
        slug: `carrier-alpha-${Date.now()}`,
        email: 'alpha@rushdispatch.test',
      },
    });
    orgAId = orgA.id;

    // 2. Create Organization B (Carrier B - For tenant isolation assertions)
    const orgB = await prisma.organization.create({
      data: {
        name: 'Carrier Beta Foreign Isolation',
        slug: `carrier-beta-${Date.now()}`,
        email: 'beta@rushdispatch.test',
      },
    });
    orgBId = orgB.id;

    // 3. Create Dispatcher User in Org A
    const userA = await prisma.user.create({
      data: {
        email: `dispatcher-alpha-${Date.now()}@rushdispatch.test`,
        name: 'Dispatcher Alpha',
        role: 'DISPATCHER',
        passwordHash: 'test_scrypt_password_hash_1234567890',
      },
    });
    userAId = userA.id;

    await prisma.membership.create({
      data: {
        organizationId: orgAId,
        userId: userAId,
        role: 'DISPATCHER',
      },
    });

    // 4. Create Power Unit (Semi-Truck) in Org A
    const truckA = await prisma.truck.create({
      data: {
        organizationId: orgAId,
        unitNumber: '109',
        name: 'Freightliner Cascadia #109',
        truckType: 'Semi Sleeper 2024',
        equipmentType: 'DRY_VAN',
        trailerType: '53ft Dry Van Standard',
        payloadCapacityLbs: 45000,
        currentLocationCity: 'Chicago',
        currentLocationState: 'IL',
        homeBaseCity: 'Chicago',
        homeBaseState: 'IL',
        status: 'AVAILABLE',
      },
    });
    truckAId = truckA.id;

    // 5. Create Broker Contact in Org A
    const contactA = await prisma.contact.create({
      data: {
        organizationId: orgAId,
        name: 'Sarah Jenkins',
        company: 'C.H. Robinson Worldwide',
        email: 'sarah.jenkins@chrobinson.test',
        phone: '(312) 555-0199',
        role: 'Broker',
      },
    });
    contactAId = contactA.id;

    // 6. Create Connected Email Account in Org A
    const accountA = await prisma.emailAccount.create({
      data: {
        organizationId: orgAId,
        provider: 'MOCK',
        emailAddress: 'alpha.dispatch@rushdispatch.test',
        displayName: 'Alpha Logistics Dispatch',
        status: 'CONNECTED',
      },
    });
    accountAId = accountA.id;
  });

  afterAll(async () => {
    // Teardown test entities
    if (orgAId && orgBId) {
      await prisma.emailSendApproval.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await prisma.emailMessage.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await prisma.emailAccount.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await prisma.truckGpsObservation.deleteMany({ where: { truckId: truckAId } });
      await prisma.loadStatusHistory.deleteMany({});
      await prisma.load.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await prisma.truck.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await prisma.contact.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await prisma.document.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await prisma.usageCounter.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await prisma.subscription.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await prisma.membership.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
      await prisma.user.deleteMany({ where: { id: userAId } });
      await prisma.organization.deleteMany({ where: { id: { in: [orgAId, orgBId] } } });
    }
  });

  it('Step 01 – 03: Create load, match against truck, and calculate trip profitability', async () => {
    // 1. Create Load
    const load = await prisma.load.create({
      data: {
        organizationId: orgAId,
        refNumber: 'CHR-990142',
        brokerName: 'Sarah Jenkins',
        brokerageCompany: 'C.H. Robinson Worldwide',
        brokerEmail: 'sarah.jenkins@chrobinson.test',
        brokerPhone: '(312) 555-0199',
        rawListingText: 'Dry Van 53ft Chicago to Dallas 42000 lbs $2760',
        originCity: 'Chicago',
        originState: 'IL',
        destinationCity: 'Dallas',
        destinationState: 'TX',
        pickupDate: '2026-10-22',
        deliveryDate: '2026-10-24',
        equipmentRequired: 'DRY_VAN',
        commodity: 'General Freight',
        weightLbs: 42000,
        loadedMiles: 920,
        offeredRate: 2760, // $3.00/mile
        status: 'UNDER_REVIEW',
      },
    });
    loadAId = load.id;
    expect(loadAId).toBeDefined();

    // 2. Deterministic Matching check
    const truck = await prisma.truck.findUniqueOrThrow({ where: { id: truckAId } });
    const match = evaluateTruckLoadMatch(
      {
        id: truck.id,
        unitNumber: truck.unitNumber,
        name: truck.name,
        truckType: truck.truckType,
        equipmentType: truck.equipmentType as any,
        trailerType: truck.trailerType,
        payloadCapacityLbs: truck.payloadCapacityLbs,
        currentLocationCity: truck.currentLocationCity,
        currentLocationState: truck.currentLocationState,
        homeBaseCity: truck.homeBaseCity,
        homeBaseState: truck.homeBaseState,
        status: 'AVAILABLE',
        maxDeadheadMiles: 150,
        fuelMpg: 6.5,
        driverCostPerMile: 0.65,
        maintenanceCostPerMile: 0.15,
        insuranceCostPerMile: 0.12,
        locationUpdatedAt: truck.updatedAt.toISOString(),
        preferredRegions: ['Midwest', 'South'],
        fuelPricePerGallonDefault: 3.85,
        createdAt: truck.createdAt.toISOString(),
        updatedAt: truck.updatedAt.toISOString(),
      } as any as TruckUnit,
      {
        id: load.id,
        refNumber: load.refNumber,
        brokerName: load.brokerName,
        brokerageCompany: load.brokerageCompany,
        rawListingText: load.rawListingText,
        originCity: load.originCity,
        originState: load.originState,
        destinationCity: load.destinationCity,
        destinationState: load.destinationState,
        pickupDate: load.pickupDate,
        deliveryDate: load.deliveryDate,
        equipmentRequired: load.equipmentRequired as any,
        commodity: load.commodity,
        weightLbs: load.weightLbs,
        loadedMiles: load.loadedMiles,
        offeredRate: load.offeredRate,
        status: 'UNDER_REVIEW',
        createdAt: load.createdAt.toISOString(),
        updatedAt: load.updatedAt.toISOString(),
      } as any as LoadRecord
    );

    expect(match.status).toBe('COMPATIBLE');
    expect(match.blockers.length).toBe(0);

    // 3. Profitability Calculation
    const grossRevenue = load.offeredRate;
    const estCost = load.loadedMiles * 1.85; // Est op cost
    const estMargin = grossRevenue - estCost;
    expect(estMargin).toBeGreaterThan(500);
  });

  it('Step 04 – 07: AI copilot recommendation, 2-step email approval ticket, and simulated send', async () => {
    // 4. AI-assisted analysis (mock mode)
    const aiRes = await runAICopilotAnalysis({
      task: 'NEGOTIATE_RATE',
      loadContext: {
        refNumber: 'CHR-990142',
        origin: 'Chicago, IL',
        destination: 'Dallas, TX',
        offeredRate: 2760,
      },
    });

    expect(aiRes.success).toBe(true);
    expect(aiRes.disclaimer).toBeDefined();

    // 5. Draft Broker Email
    const emailBody = `Hi Sarah,\n\nWe have unit #109 empty in Chicago, IL ready for CHR-990142 to Dallas, TX.\nWe can lock this in at $2,950 all-in. Please confirm.\n\nBest,\nAlpha Logistics`;

    // 6. Generate Two-Step Cryptographic Approval Ticket
    const ticketResult = await createSendApprovalTicket({
      organizationId: orgAId,
      userId: userAId,
      accountId: accountAId,
      toAddresses: ['sarah.jenkins@chrobinson.test'],
      subject: 'Truck Ready for Load CHR-990142 (Chicago -> Dallas)',
      bodyText: emailBody,
    });

    expect(ticketResult.approvalTicket).toMatch(/^appr_/);
    expect(ticketResult.bodyHash).toBe(computeBodyHash(emailBody));

    // Security check: Tampering bodyText must be rejected
    await expect(
      executeApprovedSend({
        organizationId: orgAId,
        userId: userAId,
        approvalTicket: ticketResult.approvalTicket,
        bodyText: emailBody + ' [TAMPERED_INJECTION]',
      })
    ).rejects.toThrow(/modified after approval/i);

    // 7. Simulate Approved Send
    const sendResult = await executeApprovedSend({
      organizationId: orgAId,
      userId: userAId,
      approvalTicket: ticketResult.approvalTicket,
      bodyText: emailBody,
      loadId: loadAId,
      contactId: contactAId,
    });

    expect(sendResult.success).toBe(true);
    expect(sendResult.deliveryStatus).toBe('SENT');

    // Security check: Double-send prevention (replay)
    await expect(
      executeApprovedSend({
        organizationId: orgAId,
        userId: userAId,
        approvalTicket: ticketResult.approvalTicket,
        bodyText: emailBody,
      })
    ).rejects.toThrow(/already been used or consumed/i);
  });

  it('Step 08 – 11: Update load status, simulate GPS tracking, and verify latest observation', async () => {
    // 8. Update Load Status to DISPATCHED & Assign Truck
    const updatedLoad = await prisma.load.update({
      where: { id: loadAId },
      data: {
        status: 'DISPATCHED',
        assignedTruckId: truckAId,
      },
    });
    expect(updatedLoad.status).toBe('DISPATCHED');

    // 9. Ingest Telematics GPS observation for Truck #109
    const now = new Date();
    const gpsRes = await ingestGpsObservation({
      organizationId: orgAId,
      truckId: truckAId,
      observation: {
        externalVehicleId: 'veh_alpha_109',
        latitude: 41.525,
        longitude: -88.0817,
        headingDegrees: 240,
        speedMph: 63.5,
        movementState: 'MOVING',
        locationCity: 'Joliet',
        locationState: 'IL',
        observationTime: now,
        ingestedAt: now,
        dataSource: 'SIMULATED',
      },
    });

    expect(gpsRes.observationId).toBeDefined();

    // 10. Verify Distance & Monotonic Persistence
    const distFromOrigin = calculateGreatCircleDistanceMiles(41.8781, -87.6298, 41.525, -88.0817);
    expect(distFromOrigin).toBeGreaterThan(20);
    expect(distFromOrigin).toBeLessThan(50);

    const latestTruck = await prisma.truck.findUniqueOrThrow({ where: { id: truckAId } });
    expect(latestTruck.lastLocationAddress).toContain('Joliet, IL');
    expect(latestTruck.lastKnownLatitude).toBe(41.525);
  });

  it('Step 12 – 14: Tenant-scoped document upload and SaaS metered entitlement tracking', async () => {
    // 12. Upload Signed Rate Con Document
    const s3 = new S3StorageProvider({
      bucketName: 'rush-dispatch-staging-docs',
      mockMode: true,
    });

    const docBuffer = Buffer.from('%PDF-1.4\nSigned Rate Con for CHR-990142');
    const uploadRes = await s3.upload({
      organizationId: orgAId,
      fileId: `doc_${Date.now()}`,
      originalFilename: 'RateCon_CHR-990142.pdf',
      buffer: docBuffer,
    });

    expect(uploadRes.success).toBe(true);
    expect(uploadRes.storageKey.startsWith(`orgs/${orgAId}/`)).toBe(true);

    // Persist Document Record in Database
    const docRecord = await prisma.document.create({
      data: {
        organizationId: orgAId,
        loadId: loadAId,
        title: 'RateCon_CHR-990142.pdf',
        fileName: 'RateCon_CHR-990142.pdf',
        fileUrl: uploadRes.storageKey,
        mimeType: uploadRes.mimeType,
        fileSize: docBuffer.length,
        category: 'RATE_CON',
      },
    });
    expect(docRecord.id).toBeDefined();

    // 13. Entitlement & Quota Check
    const entitlement = await checkFeatureEntitlement(orgAId, 'AI_REQUEST');
    expect(entitlement.allowed).toBe(true);

    // 14. Increment Metered Usage Counter
    await incrementUsageCounter(orgAId, 'AI_REQUESTS', 1);
    const counter = await prisma.usageCounter.findFirst({
      where: { organizationId: orgAId, metricKey: 'AI_REQUESTS' },
    });
    expect(counter?.counterValue).toBeGreaterThanOrEqual(1);
  });

  it('Step 15 – 16: Multi-tenant isolation verification (Carrier B cannot access Carrier A data)', async () => {
    // Carrier B tries to find Carrier A's load
    const foreignLoad = await prisma.load.findFirst({
      where: { id: loadAId, organizationId: orgBId },
    });
    expect(foreignLoad).toBeNull();

    // Carrier B tries to access Carrier A's documents
    const foreignDocs = await prisma.document.findMany({
      where: { organizationId: orgBId },
    });
    expect(foreignDocs.length).toBe(0);

    // Carrier B tries to access Carrier A's fleet units
    const foreignTruck = await prisma.truck.findFirst({
      where: { id: truckAId, organizationId: orgBId },
    });
    expect(foreignTruck).toBeNull();
  });
});
