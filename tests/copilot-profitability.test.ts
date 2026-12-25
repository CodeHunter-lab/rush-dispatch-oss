import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { prisma } from "../lib/prisma";
import {
  calculateLoadProfitability,
  getAuthorizedLoadProfitability,
  evaluateAndRankTrucksForLoad,
  formatProfitabilityForPrompt,
  buildDeterministicProfitabilityReply,
} from "../lib/ai/profitability";
import { NextRequest } from "next/server";
import { GET as getCopilotRoute, POST as postCopilotRoute } from "../app/api/copilot/route";

describe("Phase 4.3 — AI Load Profitability & Truck Matching Tests", () => {
  const orgAId = `test-org-a-${Date.now()}`;
  const orgBId = `test-org-b-${Date.now()}`;

  beforeEach(async () => {
    await prisma.organization.create({
      data: {
        id: orgAId,
        name: "Fleet A Logistics",
        slug: `fleet-a-${Date.now()}`,
      },
    });

    await prisma.organization.create({
      data: {
        id: orgBId,
        name: "Fleet B Carrier",
        slug: `fleet-b-${Date.now()}`,
      },
    });
  });

  afterEach(async () => {
    await prisma.organization.deleteMany({
      where: { id: { in: [orgAId, orgBId] } },
    });
  });

  describe("Deterministic Profitability Engine", () => {
    it("should calculate exact trip economics, RPM, operating costs, and margins", () => {
      const result = calculateLoadProfitability({
        rate: 2500,
        loadedMiles: 1000,
        deadheadMiles: 100, // total miles: 1100
        fuelMpg: 6.5,
        dieselPrice: 4.10,
        driverPayPerMile: 0.65,
        maintenancePerMile: 0.20,
        insurancePerMile: 0.18,
        tollsMisc: 50,
      });

      expect(result.revenue).toBe(2500);
      expect(result.loadedMiles).toBe(1000);
      expect(result.deadheadMiles).toBe(100);
      expect(result.totalMiles).toBe(1100);

      // RPM calculations
      expect(result.ratePerLoadedMile).toBe(2.50); // 2500 / 1000
      expect(result.ratePerTotalMile).toBe(2.27); // 2500 / 1100 = 2.2727...

      // Cost calculations:
      // Fuel: (1100 / 6.5) * 4.10 = 693.85
      // Driver: 1100 * 0.65 = 715.00
      // Maintenance: 1100 * 0.20 = 220.00
      // Insurance: 1100 * 0.18 = 198.00
      // Tolls: 50.00
      // Total Cost: 693.85 + 715 + 220 + 198 + 50 = 1876.85
      expect(result.driverCost).toBe(715.00);
      expect(result.maintenanceCost).toBe(220.00);
      expect(result.insuranceCost).toBe(198.00);
      expect(result.totalEstimatedCost).toBe(1876.85);

      // Margin: 2500 - 1876.85 = 623.15
      expect(result.estimatedGrossMargin).toBe(623.15);
      expect(result.marginPercentage).toBe(24.9);
      expect(result.isProfitable).toBe(true);
    });

    it("should accurately reflect deadhead impact on total operating cost and margin", () => {
      // 0 deadhead
      const zeroDeadhead = calculateLoadProfitability({
        rate: 2000,
        loadedMiles: 800,
        deadheadMiles: 0,
      });

      // 200 deadhead miles
      const heavyDeadhead = calculateLoadProfitability({
        rate: 2000,
        loadedMiles: 800,
        deadheadMiles: 200,
      });

      expect(heavyDeadhead.totalEstimatedCost).toBeGreaterThan(zeroDeadhead.totalEstimatedCost);
      expect(heavyDeadhead.estimatedGrossMargin).toBeLessThan(zeroDeadhead.estimatedGrossMargin);
      expect(heavyDeadhead.ratePerTotalMile).toBeLessThan(zeroDeadhead.ratePerTotalMile);
    });

    it("should handle zero-mile and missing-data edge cases without throwing or NaN", () => {
      const zeroMiles = calculateLoadProfitability({
        rate: 1500,
        loadedMiles: 0,
        deadheadMiles: 0,
      });

      expect(zeroMiles.ratePerLoadedMile).toBe(0);
      expect(zeroMiles.ratePerTotalMile).toBe(0);
      expect(zeroMiles.warnings.some((w) => w.includes("Loaded miles are 0"))).toBe(true);
      expect(Number.isNaN(zeroMiles.estimatedGrossMargin)).toBe(false);

      const zeroRate = calculateLoadProfitability({
        rate: 0,
        loadedMiles: 500,
      });

      expect(zeroRate.isProfitable).toBe(false);
      expect(zeroRate.warnings.some((w) => w.includes("rate is $0"))).toBe(true);
    });
  });

  describe("Intelligent Truck Matching & Ranking", () => {
    it("should rank compatible trucks by highest estimated margin and block incompatible units", async () => {
      // 1. Create load in Org A
      const testLoad = await prisma.load.create({
        data: {
          organizationId: orgAId,
          refNumber: `LD-MATCH-${Date.now()}`,
          brokerName: "Echo Logistics Rep",
          brokerageCompany: "Echo Logistics",
          originCity: "Chicago",
          originState: "IL",
          destinationCity: "Atlanta",
          destinationState: "GA",
          pickupDate: "2026-10-25",
          deliveryDate: "2026-10-26",
          equipmentRequired: "DRY_VAN",
          commodity: "Packaged Electronics",
          weightLbs: 42000,
          loadedMiles: 720,
          offeredRate: 2200,
          status: "UNDER_REVIEW",
          rawListingText: "Chicago to Atlanta Dry Van $2200",
        },
      });

      // 2. Create Truck 1: Compatible DRY_VAN, Available, 45k payload, standard costs
      await prisma.truck.create({
        data: {
          organizationId: orgAId,
          unitNumber: "T-COMPAT-1",
          name: "Cascadia Unit 1",
          truckType: "SEMI",
          equipmentType: "DRY_VAN",
          trailerType: "DRY_VAN",
          payloadCapacityLbs: 45000,
          currentLocationCity: "Chicago",
          currentLocationState: "IL",
          homeBaseCity: "Chicago",
          homeBaseState: "IL",
          status: "AVAILABLE",
          fuelMpg: 7.0, // Higher efficiency -> lower fuel cost -> higher margin!
        },
      });

      // 3. Create Truck 2: Compatible DRY_VAN, Available, 44k payload, lower MPG
      await prisma.truck.create({
        data: {
          organizationId: orgAId,
          unitNumber: "T-COMPAT-2",
          name: "Cascadia Unit 2",
          truckType: "SEMI",
          equipmentType: "DRY_VAN",
          trailerType: "DRY_VAN",
          payloadCapacityLbs: 44000,
          currentLocationCity: "Chicago",
          currentLocationState: "IL",
          homeBaseCity: "Chicago",
          homeBaseState: "IL",
          status: "AVAILABLE",
          fuelMpg: 5.5, // Lower MPG -> higher fuel cost -> lower margin
        },
      });

      // 4. Create Truck 3: INCOMPATIBLE Equipment (REEFER vs DRY_VAN)
      await prisma.truck.create({
        data: {
          organizationId: orgAId,
          unitNumber: "T-BLOCK-REEFER",
          name: "Reefer Unit",
          truckType: "SEMI",
          equipmentType: "REEFER",
          trailerType: "REEFER",
          payloadCapacityLbs: 45000,
          currentLocationCity: "Chicago",
          currentLocationState: "IL",
          homeBaseCity: "Chicago",
          homeBaseState: "IL",
          status: "AVAILABLE",
        },
      });

      // 5. Create Truck 4: OVERWEIGHT blocker (38,000 lbs cap < 42,000 lbs load)
      await prisma.truck.create({
        data: {
          organizationId: orgAId,
          unitNumber: "T-BLOCK-WEIGHT",
          name: "Light Unit",
          truckType: "SEMI",
          equipmentType: "DRY_VAN",
          trailerType: "DRY_VAN",
          payloadCapacityLbs: 38000,
          currentLocationCity: "Chicago",
          currentLocationState: "IL",
          homeBaseCity: "Chicago",
          homeBaseState: "IL",
          status: "AVAILABLE",
        },
      });

      // 6. Create Truck 5: UNAVAILABLE status (IN_TRANSIT)
      await prisma.truck.create({
        data: {
          organizationId: orgAId,
          unitNumber: "T-BLOCK-STATUS",
          name: "Busy Unit",
          truckType: "SEMI",
          equipmentType: "DRY_VAN",
          trailerType: "DRY_VAN",
          payloadCapacityLbs: 45000,
          currentLocationCity: "Chicago",
          currentLocationState: "IL",
          homeBaseCity: "Chicago",
          homeBaseState: "IL",
          status: "IN_TRANSIT",
        },
      });

      const analysis = await evaluateAndRankTrucksForLoad(orgAId, testLoad.refNumber);
      expect(analysis).not.toBeNull();
      expect(analysis!.compatibleTrucksCount).toBe(2);
      expect(analysis!.blockedTrucksCount).toBe(3);

      // Verify ranking: T-COMPAT-1 (7.0 MPG, higher margin) must be Rank #1
      expect(analysis!.rankedTrucks[0].unitNumber).toBe("T-COMPAT-1");
      expect(analysis!.rankedTrucks[0].rank).toBe(1);
      expect(analysis!.rankedTrucks[0].compatibilityStatus).toBe("COMPATIBLE");

      // Verify T-COMPAT-2 is Rank #2
      expect(analysis!.rankedTrucks[1].unitNumber).toBe("T-COMPAT-2");
      expect(analysis!.rankedTrucks[1].rank).toBe(2);

      // Verify blockers on non-compatible trucks
      const reeferTruck = analysis!.rankedTrucks.find((t) => t.unitNumber === "T-BLOCK-REEFER");
      expect(reeferTruck?.compatibilityStatus).toBe("BLOCKED");
      expect(reeferTruck?.blockers.some((b) => b.includes("Equipment blocker"))).toBe(true);

      const weightTruck = analysis!.rankedTrucks.find((t) => t.unitNumber === "T-BLOCK-WEIGHT");
      expect(weightTruck?.compatibilityStatus).toBe("BLOCKED");
      expect(weightTruck?.blockers.some((b) => b.includes("Overweight blocker"))).toBe(true);

      const statusTruck = analysis!.rankedTrucks.find((t) => t.unitNumber === "T-BLOCK-STATUS");
      expect(statusTruck?.compatibilityStatus).toBe("BLOCKED");
      expect(statusTruck?.blockers.some((b) => b.includes("status"))).toBe(true);
    });

    it("should enforce strict organization isolation for load economics queries", async () => {
      // Create load in Org B
      const orgBLoad = await prisma.load.create({
        data: {
          organizationId: orgBId,
          refNumber: `LD-ORGB-${Date.now()}`,
          brokerName: "Coyote Rep",
          brokerageCompany: "Coyote Logistics",
          originCity: "Dallas",
          originState: "TX",
          destinationCity: "Houston",
          destinationState: "TX",
          pickupDate: "2026-10-25",
          deliveryDate: "2026-10-26",
          equipmentRequired: "DRY_VAN",
          commodity: "Retail Goods",
          weightLbs: 35000,
          loadedMiles: 240,
          offeredRate: 850,
          status: "UNDER_REVIEW",
          rawListingText: "Dallas to Houston Dry Van",
        },
      });

      // Org A attempts to query Org B's load -> must return null
      const crossOrgResult = await getAuthorizedLoadProfitability(orgAId, orgBLoad.refNumber);
      expect(crossOrgResult).toBeNull();

      // Org B can query its own load
      const validResult = await getAuthorizedLoadProfitability(orgBId, orgBLoad.refNumber);
      expect(validResult).not.toBeNull();
      expect(validResult!.load.refNumber).toBe(orgBLoad.refNumber);
    });

    it("should verify no database mutations occur during profitability and matching evaluations", async () => {
      const loadRef = `LD-MUTATION-${Date.now()}`;
      await prisma.load.create({
        data: {
          organizationId: orgAId,
          refNumber: loadRef,
          brokerName: "TQL Rep",
          brokerageCompany: "TQL",
          originCity: "Chicago",
          originState: "IL",
          destinationCity: "St. Louis",
          destinationState: "MO",
          pickupDate: "2026-10-26",
          deliveryDate: "2026-10-27",
          equipmentRequired: "DRY_VAN",
          commodity: "General Freight",
          weightLbs: 34000,
          loadedMiles: 300,
          offeredRate: 1100,
          status: "UNDER_REVIEW",
          rawListingText: "Chicago to St. Louis",
        },
      });

      const loadsBefore = await prisma.load.count({ where: { organizationId: orgAId } });
      const trucksBefore = await prisma.truck.count({ where: { organizationId: orgAId } });

      await evaluateAndRankTrucksForLoad(orgAId, loadRef);

      const loadsAfter = await prisma.load.count({ where: { organizationId: orgAId } });
      const trucksAfter = await prisma.truck.count({ where: { organizationId: orgAId } });

      expect(loadsAfter).toBe(loadsBefore);
      expect(trucksAfter).toBe(trucksBefore);
    });

    it("should generate clear deterministic explanations when AI provider is offline", async () => {
      const loadRef = `LD-OFFLINE-${Date.now()}`;
      await prisma.load.create({
        data: {
          organizationId: orgAId,
          refNumber: loadRef,
          brokerName: "J.B. Hunt Rep",
          brokerageCompany: "J.B. Hunt",
          originCity: "Chicago",
          originState: "IL",
          destinationCity: "Columbus",
          destinationState: "OH",
          pickupDate: "2026-10-25",
          deliveryDate: "2026-10-26",
          equipmentRequired: "DRY_VAN",
          commodity: "Consumer Goods",
          weightLbs: 36000,
          loadedMiles: 360,
          offeredRate: 1300,
          status: "UNDER_REVIEW",
          rawListingText: "Chicago to Columbus Dry Van",
        },
      });

      const analysis = await evaluateAndRankTrucksForLoad(orgAId, loadRef);
      expect(analysis).not.toBeNull();

      const explanation = buildDeterministicProfitabilityReply(analysis!);
      expect(explanation).toContain("Trip Profitability & Truck Matching Analysis (Deterministic Ground Truth)");
      expect(explanation).toContain(`Load ${loadRef}`);
      expect(explanation).toContain("Gross Revenue: $1,300");
      expect(explanation).toContain("Status: ✅ Profitable");
    });
  });

  describe("API Route Integration (GET /api/copilot?loadRef=...)", () => {
    it("should return match analysis via GET /api/copilot?loadRef=...", async () => {
      const loadRef = `API-TEST-LD-${Date.now()}`;
      const defaultOrgId = (await prisma.organization.findFirst())?.id || orgAId;

      await prisma.load.create({
        data: {
          organizationId: defaultOrgId,
          refNumber: loadRef,
          brokerName: "Sam Broker",
          brokerageCompany: "CH Robinson",
          originCity: "Chicago",
          originState: "IL",
          destinationCity: "Dallas",
          destinationState: "TX",
          pickupDate: "2026-10-25",
          deliveryDate: "2026-10-27",
          equipmentRequired: "DRY_VAN",
          commodity: "Paper",
          weightLbs: 38000,
          loadedMiles: 920,
          offeredRate: 2350,
          status: "UNDER_REVIEW",
          rawListingText: "Chicago to Dallas",
        },
      });

      const req = new NextRequest(`http://localhost:3000/api/copilot?loadRef=${loadRef}`);
      const res = await getCopilotRoute(req);

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.matchAnalysis).toBeDefined();
      expect(data.matchAnalysis.load.refNumber).toBe(loadRef);
      expect(data.matchAnalysis.profitability.revenue).toBe(2350);

      // Cleanup
      await prisma.load.deleteMany({ where: { refNumber: loadRef } });
    });
  });
});
