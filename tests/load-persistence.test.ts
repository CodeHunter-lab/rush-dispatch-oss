import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { GET as getLoads, POST as createLoad } from "../app/api/loads/route";
import { PUT as updateLoad, DELETE as deleteLoad } from "../app/api/loads/[id]/route";
import { POST as transitionStatus } from "../app/api/loads/[id]/status/route";
import { POST as assignLoad } from "../app/api/loads/[id]/assign/route";
import { POST as createTruck } from "../app/api/trucks/route";
import { prisma } from "../lib/prisma";

describe("Load & Dispatch Board Persistence & Multi-Tenant Isolation Tests", () => {
  const testRefNumber = `LD-TEST-${Date.now()}`;
  let createdLoadId: string;
  let testTruckId: string;
  const testUnitNumber = `TRK-LD-${Date.now()}`;

  it("should create a load via POST /api/loads and persist to SQLite database", async () => {
    const loadPayload = {
      refNumber: testRefNumber,
      brokerName: "Alice Broker",
      brokerageCompany: "Apex Logistics LLC",
      brokerPhone: "555-0199",
      brokerEmail: "alice@apexlogistics.com",
      rawListingText: `Apex Load: ${testRefNumber} Atlanta GA to Dallas TX, 53V, 42000 lbs, $2400`,
      originCity: "Atlanta",
      originState: "GA",
      destinationCity: "Dallas",
      destinationState: "TX",
      pickupDate: "2026-10-20",
      deliveryDate: "2026-10-22",
      equipmentRequired: "DRY_VAN",
      commodity: "Consumer Goods",
      weightLbs: 42000,
      loadedMiles: 780,
      offeredRate: 2400,
      stopsCount: 2,
      status: "UNDER_REVIEW",
      specialInstructions: "No pallet jack required, dock high",
    };

    const req = new NextRequest("http://localhost:3000/api/loads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(loadPayload),
    });

    const res = await createLoad(req);
    expect(res.status).toBe(201);

    const created = await res.json();
    expect(created.id).toBeDefined();
    expect(created.refNumber).toBe(testRefNumber);
    expect(created.originCity).toBe("Atlanta");
    expect(created.destinationCity).toBe("Dallas");
    expect(created.weightLbs).toBe(42000);
    expect(created.offeredRate).toBe(2400);
    expect(created.status).toBe("UNDER_REVIEW");
    createdLoadId = created.id;

    // Verify record in SQLite directly via Prisma
    const inDb = await prisma.load.findUnique({
      where: { id: created.id },
    });
    expect(inDb).not.toBeNull();
    expect(inDb?.refNumber).toBe(testRefNumber);
    expect(inDb?.originState).toBe("GA");
    expect(inDb?.destinationState).toBe("TX");
  });

  it("should retrieve the persisted load via GET /api/loads (simulating browser refresh)", async () => {
    const req = new NextRequest("http://localhost:3000/api/loads");
    const res = await getLoads(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    const loads = Array.isArray(data) ? data : data.loads;
    expect(Array.isArray(loads)).toBe(true);

    const match = loads.find((l: any) => l.id === createdLoadId);
    expect(match).toBeDefined();
    expect(match.refNumber).toBe(testRefNumber);
    expect(match.brokerageCompany).toBe("Apex Logistics LLC");
    expect(match.loadedMiles).toBe(780);
    expect(match.offeredRate).toBe(2400);
  });

  it("should update load details via PUT /api/loads/[id] and persist changes", async () => {
    const updatePayload = {
      refNumber: testRefNumber,
      brokerName: "Alice Broker",
      brokerageCompany: "Apex Logistics LLC",
      originCity: "Atlanta",
      originState: "GA",
      destinationCity: "Fort Worth",
      destinationState: "TX",
      pickupDate: "2026-10-20",
      deliveryDate: "2026-10-22",
      equipmentRequired: "DRY_VAN",
      commodity: "Consumer Goods High Priority",
      weightLbs: 41000,
      loadedMiles: 805,
      offeredRate: 2550,
      status: "UNDER_REVIEW",
    };

    const req = new NextRequest(`http://localhost:3000/api/loads/${createdLoadId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updatePayload),
    });

    const res = await updateLoad(req, { params: { id: createdLoadId } });
    expect(res.status).toBe(200);

    const updated = await res.json();
    expect(updated.destinationCity).toBe("Fort Worth");
    expect(updated.offeredRate).toBe(2550);

    // Verify in database
    const inDb = await prisma.load.findUnique({ where: { id: createdLoadId } });
    expect(inDb?.destinationCity).toBe("Fort Worth");
    expect(inDb?.offeredRate).toBe(2550);
  });

  it("should block assignment if equipment or weight is incompatible", async () => {
    // Create an incompatible truck (e.g. FLATBED instead of DRY_VAN, or low capacity)
    const incompTruckReq = new NextRequest("http://localhost:3000/api/trucks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        unitNumber: `FLAT-${Date.now()}`,
        name: "Flatbed Unit",
        truckType: "Flatbed Semi",
        equipmentType: "FLATBED",
        payloadCapacityLbs: 45000,
        currentLocationCity: "Atlanta",
        currentLocationState: "GA",
        homeBaseCity: "Atlanta",
        homeBaseState: "GA",
      }),
    });
    const incompTruckRes = await createTruck(incompTruckReq);
    const incompTruck = await incompTruckRes.json();

    const assignReq = new NextRequest(`http://localhost:3000/api/loads/${createdLoadId}/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ truckId: incompTruck.id }),
    });

    const assignRes = await assignLoad(assignReq, { params: { id: createdLoadId } });
    expect(assignRes.status).toBe(400);

    const errorBody = await assignRes.json();
    expect(errorBody.error).toMatch(/Incompatible Equipment Blocker/);
  });

  it("should atomically assign compatible truck and update truck to RESERVED", async () => {
    // Create compatible DRY_VAN truck
    const truckReq = new NextRequest("http://localhost:3000/api/trucks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        unitNumber: testUnitNumber,
        name: `Unit #${testUnitNumber}`,
        truckType: "Sleeper Cab Semi",
        equipmentType: "DRY_VAN",
        payloadCapacityLbs: 45000,
        currentLocationCity: "Atlanta",
        currentLocationState: "GA",
        homeBaseCity: "Atlanta",
        homeBaseState: "GA",
      }),
    });
    const truckRes = await createTruck(truckReq);
    expect(truckRes.status).toBe(201);
    const truckData = await truckRes.json();
    testTruckId = truckData.id;

    // Assign to load
    const assignReq = new NextRequest(`http://localhost:3000/api/loads/${createdLoadId}/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ truckId: testTruckId }),
    });

    const assignRes = await assignLoad(assignReq, { params: { id: createdLoadId } });
    expect(assignRes.status).toBe(200);

    const assignedLoad = await assignRes.json();
    expect(assignedLoad.assignedTruckId).toBe(testTruckId);
    expect(assignedLoad.status).toBe("BOOKED");

    // Verify truck status updated to RESERVED in DB
    const truckInDb = await prisma.truck.findUnique({ where: { id: testTruckId } });
    expect(truckInDb?.status).toBe("RESERVED");

    // Verify status history created
    const history = await prisma.loadStatusHistory.findMany({
      where: { loadId: createdLoadId },
    });
    expect(history.length).toBeGreaterThan(0);
    expect(history.some((h) => h.newStatus === "BOOKED")).toBe(true);
  });

  it("should transition load status and update truck status synchronously", async () => {
    // 1. Move to IN_TRANSIT
    const statusReq = new NextRequest(`http://localhost:3000/api/loads/${createdLoadId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: "IN_TRANSIT",
        reason: "Driver picked up and rolling on I-20 W",
      }),
    });

    const statusRes = await transitionStatus(statusReq, { params: { id: createdLoadId } });
    expect(statusRes.status).toBe(200);

    const inTransitLoad = await statusRes.json();
    expect(inTransitLoad.status).toBe("IN_TRANSIT");

    // Verify truck transitioned to IN_TRANSIT
    let truckInDb = await prisma.truck.findUnique({ where: { id: testTruckId } });
    expect(truckInDb?.status).toBe("IN_TRANSIT");

    // 2. Move to DELIVERED -> truck returns to AVAILABLE
    const deliveredReq = new NextRequest(`http://localhost:3000/api/loads/${createdLoadId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: "DELIVERED",
        reason: "Clean delivery signed at receiver dock",
      }),
    });

    const deliveredRes = await transitionStatus(deliveredReq, { params: { id: createdLoadId } });
    expect(deliveredRes.status).toBe(200);

    // Verify truck returned to AVAILABLE
    truckInDb = await prisma.truck.findUnique({ where: { id: testTruckId } });
    expect(truckInDb?.status).toBe("AVAILABLE");
  });

  it("should isolate loads across different organizations (multi-tenant boundary)", async () => {
    // Create another organization
    const orgB = await prisma.organization.create({
      data: {
        name: `Foreign Org ${Date.now()}`,
        slug: `foreign-org-${Date.now()}`,
      },
    });

    // Create a load belonging to Org B
    const orgBLoad = await prisma.load.create({
      data: {
        organizationId: orgB.id,
        refNumber: `ORG-B-${Date.now()}`,
        brokerName: "Org B Rep",
        brokerageCompany: "Secret Freight",
        rawListingText: "Secret listing",
        originCity: "Seattle",
        originState: "WA",
        destinationCity: "Portland",
        destinationState: "OR",
        pickupDate: "2026-10-25",
        deliveryDate: "2026-10-25",
        equipmentRequired: "REEFER",
        commodity: "Berries",
        weightLbs: 35000,
        loadedMiles: 175,
        offeredRate: 800,
      },
    });

    // Request from default organization context
    const req = new NextRequest("http://localhost:3000/api/loads");
    const res = await getLoads(req);
    const data = await res.json();
    const loads = Array.isArray(data) ? data : data.loads;

    // Default org must NOT see Org B's load
    const leakedLoad = loads.find((l: any) => l.id === orgBLoad.id);
    expect(leakedLoad).toBeUndefined();

    // Org A cannot delete Org B's load
    const deleteReq = new NextRequest(`http://localhost:3000/api/loads/${orgBLoad.id}`, {
      method: "DELETE",
    });
    const deleteRes = await deleteLoad(deleteReq, { params: { id: orgBLoad.id } });
    expect(deleteRes.status).toBe(404);
  });

  it("should cleanly delete the test load via DELETE /api/loads/[id]", async () => {
    const req = new NextRequest(`http://localhost:3000/api/loads/${createdLoadId}`, {
      method: "DELETE",
    });

    const res = await deleteLoad(req, { params: { id: createdLoadId } });
    expect(res.status).toBe(200);

    // Verify removed from SQLite
    const inDb = await prisma.load.findUnique({ where: { id: createdLoadId } });
    expect(inDb).toBeNull();
  });
});
