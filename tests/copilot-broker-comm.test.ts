import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { prisma } from "../lib/prisma";
import {
  calculateCounteroffer,
  getAuthorizedBrokerCommContext,
  generateDeterministicBrokerDraft,
  BROKER_COMM_WORKFLOWS,
  ResolvedBrokerContext,
} from "../lib/ai/broker-comm";
import { ensureDefaultOrganization } from "../lib/auth/session";
import { NextRequest } from "next/server";
import { POST as postBrokerDraftRoute } from "../app/api/copilot/broker-draft/route";
import { GET as getCommunicationsRoute, POST as postCommunicationsRoute } from "../app/api/communications/route";

describe("Phase 4.4 — AI Broker Communication & Rate Negotiation Assistant Tests", () => {
  let defaultOrgId: string;
  const foreignOrgId = `test-foreign-org-${Date.now()}`;

  let defaultLoadId: string;
  let defaultContactId: string;
  let foreignContactId: string;
  let testRefNumber: string;

  beforeEach(async () => {
    // 1. Ensure default organization (used by routes in test environment)
    const def = await ensureDefaultOrganization();
    defaultOrgId = def.orgId;

    // 2. Create Foreign Organization for cross-tenant tests
    await prisma.organization.create({
      data: {
        id: foreignOrgId,
        name: "Foreign Carrier Corp",
        slug: `foreign-carrier-${Date.now()}`,
      },
    });

    testRefNumber = `ECHO-${Date.now()}`;

    // 3. Create Truck and Driver in default organization
    const truck = await prisma.truck.create({
      data: {
        organizationId: defaultOrgId,
        unitNumber: `U-${Date.now()}`,
        name: "Freightliner Cascadia #105",
        truckType: "SEMI",
        equipmentType: "DRY_VAN",
        trailerType: "DRY_VAN_53",
        payloadCapacityLbs: 45000,
        currentLocationCity: "Chicago",
        currentLocationState: "IL",
        homeBaseCity: "Chicago",
        homeBaseState: "IL",
        status: "AVAILABLE",
        fuelMpg: 6.8,
        driverCostPerMile: 0.65,
      },
    });

    const driver = await prisma.driver.create({
      data: {
        organizationId: defaultOrgId,
        fullName: "Marcus Vance",
        phone: "(312) 555-7890",
        homeBase: "Chicago, IL",
        assignedTruckId: truck.id,
        isAvailable: true,
      },
    });

    // 4. Create Broker Contact in default organization
    const contact = await prisma.contact.create({
      data: {
        organizationId: defaultOrgId,
        name: "Sarah Jenkins",
        company: "Echo Global Logistics",
        role: "Senior Freight Broker",
        email: "sjenkins@echo.com",
        phone: "(312) 555-2345",
        rating: 5,
      },
    });
    defaultContactId = contact.id;

    // 5. Create Load in default organization
    const load = await prisma.load.create({
      data: {
        organizationId: defaultOrgId,
        refNumber: testRefNumber,
        brokerName: "Sarah Jenkins",
        brokerageCompany: "Echo Global Logistics",
        brokerEmail: "sjenkins@echo.com",
        brokerPhone: "(312) 555-2345",
        rawListingText: "Chicago to Dallas 53 Dry Van 42000 lbs",
        originCity: "Chicago",
        originState: "IL",
        destinationCity: "Dallas",
        destinationState: "TX",
        pickupDate: "2026-10-25",
        pickupTimeWindow: "08:00 - 12:00",
        deliveryDate: "2026-10-27",
        deliveryTimeWindow: "08:00 - 15:00",
        equipmentRequired: "DRY_VAN",
        commodity: "Consumer Packaged Goods",
        weightLbs: 42000,
        loadedMiles: 925,
        offeredRate: 2300,
        status: "UNDER_REVIEW",
        assignedTruckId: truck.id,
        assignedDriverId: driver.id,
      },
    });
    defaultLoadId = load.id;

    // 6. Create Foreign Contact in Foreign Organization
    const foreignContact = await prisma.contact.create({
      data: {
        organizationId: foreignOrgId,
        name: "Foreign Broker",
        company: "Secret Brokerage Inc",
        role: "Broker",
      },
    });
    foreignContactId = foreignContact.id;
  });

  afterEach(async () => {
    // Clean up test records
    await prisma.communicationRecord.deleteMany({
      where: {
        OR: [
          { organizationId: foreignOrgId },
          { contactId: defaultContactId },
          { loadId: defaultLoadId },
        ],
      },
    });
    await prisma.load.deleteMany({
      where: { id: defaultLoadId },
    });
    await prisma.driver.deleteMany({
      where: { fullName: "Marcus Vance" },
    });
    await prisma.truck.deleteMany({
      where: { name: "Freightliner Cascadia #105" },
    });
    await prisma.contact.deleteMany({
      where: { id: { in: [defaultContactId, foreignContactId] } },
    });
    await prisma.organization.deleteMany({
      where: { id: foreignOrgId },
    });
  });

  describe("Deterministic Counteroffer Engine", () => {
    it("should calculate suggested counteroffer based on operating costs and target margin", () => {
      const result = calculateCounteroffer({
        offeredRate: 2000,
        loadedMiles: 800,
        deadheadMiles: 50, // total miles: 850
        targetMarginPercent: 20, // 20% margin
        fuelMpg: 6.5,
        dieselPrice: 4.10,
        driverPayPerMile: 0.65,
        maintenancePerMile: 0.20,
        insurancePerMile: 0.18,
        tollsMisc: 0,
      });

      expect(result.estimatedOperatingCost).toBeCloseTo(1411.65, 1);
      expect(result.totalMiles).toBe(850);
      expect(result.suggestedCounteroffer).toBeGreaterThanOrEqual(result.offeredRate);
      expect(result.suggestedProfit).toBeGreaterThan(0);
      expect(result.assumptions.length).toBeGreaterThan(0);
    });

    it("should increase suggested counteroffer when deadhead miles increase", () => {
      const lowDeadhead = calculateCounteroffer({
        offeredRate: 1500,
        loadedMiles: 900,
        deadheadMiles: 20,
        targetMarginPercent: 20,
      });

      const highDeadhead = calculateCounteroffer({
        offeredRate: 1500,
        loadedMiles: 900,
        deadheadMiles: 150,
        targetMarginPercent: 20,
      });

      expect(highDeadhead.estimatedOperatingCost).toBeGreaterThan(lowDeadhead.estimatedOperatingCost);
      expect(highDeadhead.suggestedCounteroffer).toBeGreaterThan(lowDeadhead.suggestedCounteroffer);
    });
  });

  describe("Missing Information Placeholders & Deterministic Drafts", () => {
    it("should insert clear bracketed placeholders when driver, truck, or appointments are missing", () => {
      const bareContext: ResolvedBrokerContext = {
        brokerName: "[Broker Representative]",
        brokerCompany: "[Brokerage Company]",
        brokerEmail: "[broker@brokerage.com]",
        brokerPhone: "[Broker Phone]",
        isBrokerKnown: false,
        refNumber: "[Load Reference #]",
        origin: "[Origin City, ST]",
        destination: "[Destination City, ST]",
        pickupDate: "[Pickup Date]",
        pickupTimeWindow: "[Pickup Time Window]",
        deliveryDate: "[Delivery Date]",
        deliveryTimeWindow: "[Delivery Time Window]",
        equipmentRequired: "[Equipment Type: 53' Van/Reefer]",
        commodity: "[General Freight / Commodity]",
        weightLbs: 0,
        loadedMiles: 0,
        offeredRate: 0,
        status: "UNDER_REVIEW",
        isLoadKnown: false,
        assignedTruckUnit: "[Truck Unit #]",
        assignedDriverName: "[Driver Name]",
        assignedDriverPhone: "[Driver Phone]",
        isDriverAssigned: false,
        isTruckAssigned: false,
        deadheadMiles: 0,
      };

      const draft = generateDeterministicBrokerDraft("pickup_confirmation", bareContext);

      expect(draft).toContain("[Driver Name]");
      expect(draft).toContain("[Driver Phone]");
      expect(draft).toContain("[Truck Unit #]");
      expect(draft).toContain("[Pickup Date]");
      expect(draft).toContain("[Pickup Time Window]");
      expect(draft).not.toContain("John Doe");
      expect(draft).not.toContain("555-1234");
    });

    it("should generate appropriate professional content for all 10 standard workflows", () => {
      const sampleContext: ResolvedBrokerContext = {
        brokerName: "Sarah Jenkins",
        brokerCompany: "Echo Global Logistics",
        brokerEmail: "sjenkins@echo.com",
        brokerPhone: "(312) 555-2345",
        isBrokerKnown: true,
        refNumber: "ECHO-992104",
        origin: "Chicago, IL",
        destination: "Dallas, TX",
        pickupDate: "2026-10-25",
        pickupTimeWindow: "08:00 - 12:00",
        deliveryDate: "2026-10-27",
        deliveryTimeWindow: "08:00 - 15:00",
        equipmentRequired: "53' Dry Van",
        commodity: "Consumer Packaged Goods",
        weightLbs: 42000,
        loadedMiles: 925,
        offeredRate: 2300,
        status: "UNDER_REVIEW",
        isLoadKnown: true,
        assignedTruckUnit: "Unit #105",
        assignedDriverName: "Marcus Vance",
        assignedDriverPhone: "(312) 555-7890",
        isDriverAssigned: true,
        isTruckAssigned: true,
        deadheadMiles: 40,
        currentLocation: "Little Rock, AR (I-40 MM 138)",
        updatedEta: "Tomorrow 09:00 AM",
        delayReason: "High crosswinds on I-40 corridor",
        detentionHours: 2.5,
        hourlyDetentionRate: 50,
        invoiceNumber: "INV-8891",
        invoiceAmount: 2650,
      };

      for (const wf of BROKER_COMM_WORKFLOWS) {
        const text = generateDeterministicBrokerDraft(wf.id, sampleContext);
        expect(text).toBeTruthy();
        expect(text.length).toBeGreaterThan(50);
        expect(text).toContain("ECHO-992104");
      }
    });
  });

  describe("Database Context Resolution & Multi-Tenant Organization Isolation", () => {
    it("should resolve verified database records when load belongs to authorized organization", async () => {
      const ctx = await getAuthorizedBrokerCommContext(defaultOrgId, {
        loadId: defaultLoadId,
        contactId: defaultContactId,
      });

      expect(ctx.isLoadKnown).toBe(true);
      expect(ctx.isBrokerKnown).toBe(true);
      expect(ctx.refNumber).toBe(testRefNumber);
      expect(ctx.brokerName).toBe("Sarah Jenkins");
      expect(ctx.brokerCompany).toBe("Echo Global Logistics");
      expect(ctx.assignedDriverName).toBe("Marcus Vance");
      expect(ctx.offeredRate).toBe(2300);
      expect(ctx.loadedMiles).toBe(925);
    });

    it("should enforce strict multi-tenant isolation and not leak records to other organizations", async () => {
      // Foreign organization attempts to access default organization's load and contact
      const ctx = await getAuthorizedBrokerCommContext(foreignOrgId, {
        loadId: defaultLoadId,
        contactId: defaultContactId,
      });

      // Context must be rejected or resolved as unknown placeholders
      expect(ctx.isLoadKnown).toBe(false);
      expect(ctx.isBrokerKnown).toBe(false);
      expect(ctx.refNumber).toBe("[Load Reference #]");
      expect(ctx.brokerName).toBe("[Broker Representative]");
      expect(ctx.assignedDriverName).toBe("[Driver Name]");
      expect(ctx.assignedTruckUnit).toBe("[Truck Unit #]");
    });
  });

  describe("Draft Generation Endpoint (POST /api/copilot/broker-draft)", () => {
    it("should generate draft using authorized DB context without mutating the database", async () => {
      const recordsBefore = await prisma.communicationRecord.count({
        where: { organizationId: defaultOrgId },
      });

      const req = new NextRequest("http://localhost:3000/api/copilot/broker-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowId: "rate_negotiation",
          loadId: defaultLoadId,
          contactId: defaultContactId,
          targetMarginPercent: 20,
        }),
      });

      const res = await postBrokerDraftRoute(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.text).toBeTruthy();
      expect(data.text).toContain(testRefNumber);
      expect(data.workflowId).toBe("rate_negotiation");
      expect(data.context.refNumber).toBe(testRefNumber);
      expect(data.counterAnalysis).toBeDefined();

      // Verify that generating a draft does NOT write to communication records
      const recordsAfter = await prisma.communicationRecord.count({
        where: { organizationId: defaultOrgId },
      });
      expect(recordsAfter).toBe(recordsBefore);
    });

    it("should return validation error for unrecognized workflowId", async () => {
      const req = new NextRequest("http://localhost:3000/api/copilot/broker-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowId: "unrecognized_invalid_workflow",
        }),
      });

      const res = await postBrokerDraftRoute(req);
      expect(res.status).toBe(400);
    });
  });

  describe("Explicit Save Approval & Communication Record Persistence (POST /api/communications)", () => {
    it("should persist an approved communication draft to SQLite on explicit user save action", async () => {
      const draftMessage = `Hi Sarah, regarding Load ${testRefNumber}: We can lock this in for $2,650 all-in. Rush Dispatch Operations`;

      const req = new NextRequest("http://localhost:3000/api/communications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId: defaultContactId,
          loadId: defaultLoadId,
          channel: "EMAIL",
          contactPerson: "Sarah Jenkins",
          summary: draftMessage,
          outcome: "COUNTEROFFER_SUBMITTED",
          agreedTerms: "$2,650 all-in",
          nextFollowUpDate: "2026-10-25",
        }),
      });

      const res = await postCommunicationsRoute(req);
      expect(res.status).toBe(201);
      const savedRecord = await res.json();

      expect(savedRecord.id).toBeTruthy();
      expect(savedRecord.organizationId).toBe(defaultOrgId);
      expect(savedRecord.contactId).toBe(defaultContactId);
      expect(savedRecord.loadId).toBe(defaultLoadId);
      expect(savedRecord.channel).toBe("EMAIL");
      expect(savedRecord.contactPerson).toBe("Sarah Jenkins");
      expect(savedRecord.summary).toBe(draftMessage);
      expect(savedRecord.outcome).toBe("COUNTEROFFER_SUBMITTED");
      expect(savedRecord.agreedTerms).toBe("$2,650 all-in");

      // Verify in SQLite database directly
      const dbRecord = await prisma.communicationRecord.findUnique({
        where: { id: savedRecord.id },
      });
      expect(dbRecord).not.toBeNull();
      expect(dbRecord?.organizationId).toBe(defaultOrgId);
    });

    it("should reject saving communication record referencing another organization's contact", async () => {
      const req = new NextRequest("http://localhost:3000/api/communications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId: foreignContactId, // belongs to foreign org
          channel: "EMAIL",
          contactPerson: "Sarah Jenkins",
          summary: "Inquiry message",
        }),
      });

      const res = await postCommunicationsRoute(req);
      expect(res.status).toBe(404);
      const data = await res.json();
      expect(data.error).toContain("Referenced contact not found in authorized organization");
    });

    it("should retrieve communication records scoped strictly to authorized organization", async () => {
      // Save record in default org
      const rec = await prisma.communicationRecord.create({
        data: {
          organizationId: defaultOrgId,
          contactId: defaultContactId,
          loadId: defaultLoadId,
          channel: "PHONE",
          contactPerson: "Sarah Jenkins",
          summary: "Check call conducted with broker",
          outcome: "ON_SCHEDULE",
        },
      });

      // Save record in foreign org
      await prisma.communicationRecord.create({
        data: {
          organizationId: foreignOrgId,
          channel: "EMAIL",
          contactPerson: "Dave from CHR",
          summary: "Different broker message in foreign org",
        },
      });

      // Query default org
      const req = new NextRequest("http://localhost:3000/api/communications");
      const res = await getCommunicationsRoute(req);
      const list = await res.json();

      expect(list.length).toBeGreaterThan(0);
      const found = list.find((item: any) => item.id === rec.id);
      expect(found).toBeDefined();
      expect(found.organizationId).toBe(defaultOrgId);
      expect(found.contactPerson).toBe("Sarah Jenkins");

      // Verify no records from foreign org leaked into list
      const foreignLeaked = list.find((item: any) => item.organizationId === foreignOrgId);
      expect(foreignLeaked).toBeUndefined();
    });
  });
});
