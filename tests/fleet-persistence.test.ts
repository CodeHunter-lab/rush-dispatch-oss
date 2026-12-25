import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { GET as getTrucks, POST as createTruck } from "../app/api/trucks/route";
import { DELETE as deleteTruck } from "../app/api/trucks/[id]/route";
import { prisma } from "../lib/prisma";

describe("Fleet Persistence & Multi-Tenant Isolation Tests", () => {
  const testUnitNumber = `TEST-${Date.now()}`;

  it("should create a new truck via POST /api/trucks and persist it to SQLite", async () => {
    const payload = {
      unitNumber: testUnitNumber,
      name: `Freightliner Test ${testUnitNumber}`,
      truckType: "Sleeper Cab Semi",
      equipmentType: "DRY_VAN",
      trailerType: "53ft Dry Van Standard",
      payloadCapacityLbs: 45000,
      currentLocationCity: "Chicago",
      currentLocationState: "IL",
      homeBaseCity: "Chicago",
      homeBaseState: "IL",
      status: "AVAILABLE",
      maxDeadheadMiles: 150,
      fuelMpg: 6.5,
      notes: "Persistence verification test unit",
    };

    const req = new NextRequest("http://localhost:3000/api/trucks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const res = await createTruck(req);
    expect(res.status).toBe(201);

    const created = await res.json();
    expect(created.id).toBeDefined();
    expect(created.unitNumber).toBe(testUnitNumber);
    expect(created.currentLocationCity).toBe("Chicago");

    // Direct database check to verify persistent storage
    const inDb = await prisma.truck.findUnique({
      where: { id: created.id },
    });
    expect(inDb).not.toBeNull();
    expect(inDb?.unitNumber).toBe(testUnitNumber);
  });

  it("should load the newly created truck from GET /api/trucks (simulating browser reload)", async () => {
    const req = new NextRequest("http://localhost:3000/api/trucks");
    const res = await getTrucks(req);
    expect(res.status).toBe(200);

    const trucks = await res.json();
    expect(Array.isArray(trucks)).toBe(true);

    const match = trucks.find((t: any) => t.unitNumber === testUnitNumber);
    expect(match).toBeDefined();
    expect(match.currentLocationCity).toBe("Chicago");
    expect(match.currentLocationState).toBe("IL");
  });

  it("should reject duplicate unit number registration in the same organization", async () => {
    const duplicatePayload = {
      unitNumber: testUnitNumber,
      currentLocationCity: "Dallas",
      currentLocationState: "TX",
      homeBaseCity: "Dallas",
      homeBaseState: "TX",
    };

    const req = new NextRequest("http://localhost:3000/api/trucks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(duplicatePayload),
    });

    const res = await createTruck(req);
    expect(res.status).toBe(400);

    const body = await res.json();
    expect(body.error).toContain("already registered");
  });

  it("should delete the persisted truck via DELETE /api/trucks/[id] and verify removal across refresh", async () => {
    // Find the truck in DB
    const truck = await prisma.truck.findFirst({
      where: { unitNumber: testUnitNumber },
    });
    expect(truck).not.toBeNull();

    const deleteReq = new NextRequest(`http://localhost:3000/api/trucks/${truck!.id}`, {
      method: "DELETE",
    });

    const deleteRes = await deleteTruck(deleteReq, { params: { id: truck!.id } });
    expect(deleteRes.status).toBe(200);

    // Verify deleted from SQLite database
    const inDb = await prisma.truck.findUnique({
      where: { id: truck!.id },
    });
    expect(inDb).toBeNull();

    // Verify subsequent GET (simulating browser refresh after delete) does not return it
    const getReq = new NextRequest("http://localhost:3000/api/trucks");
    const getRes = await getTrucks(getReq);
    const refreshedTrucks = await getRes.json();
    const match = refreshedTrucks.find((t: any) => t.unitNumber === testUnitNumber);
    expect(match).toBeUndefined();
  });
});
