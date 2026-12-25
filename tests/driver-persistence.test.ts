import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { GET as getDrivers, POST as createDriver } from "../app/api/drivers/route";
import { PUT as updateDriver, DELETE as deleteDriver } from "../app/api/drivers/[id]/route";
import { POST as createTruck } from "../app/api/trucks/route";
import { prisma } from "../lib/prisma";

describe("Driver Persistence & Multi-Tenant Isolation Tests", () => {
  const testDriverName = `Test Driver ${Date.now()}`;
  const testPhone = `555-${Math.floor(1000 + Math.random() * 9000)}`;
  let createdDriverId: string;
  let testTruckId: string;
  const testUnitNumber = `DRV-TRK-${Date.now()}`;

  it("should create a driver linked to a power unit via POST /api/drivers and persist to SQLite", async () => {
    // 1. Create a test truck to pair with
    const truckReq = new NextRequest("http://localhost:3000/api/trucks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        unitNumber: testUnitNumber,
        name: `Unit #${testUnitNumber}`,
        truckType: "Semi Sleeper",
        equipmentType: "DRY_VAN",
        currentLocationCity: "Chicago",
        currentLocationState: "IL",
        homeBaseCity: "Chicago",
        homeBaseState: "IL",
      }),
    });
    const truckRes = await createTruck(truckReq);
    expect(truckRes.status).toBe(201);
    const truckData = await truckRes.json();
    testTruckId = truckData.id;

    // 2. Create driver paired with this truck
    const driverPayload = {
      fullName: testDriverName,
      phone: testPhone,
      email: "test.driver@rushdispatch.com",
      homeBase: "Gary, IN",
      assignedTruckId: testTruckId,
      licenseVerified: true,
      medicalCertVerified: true,
      notes: "Safe CDL-A driver with hazmat endorsement",
    };

    const req = new NextRequest("http://localhost:3000/api/drivers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(driverPayload),
    });

    const res = await createDriver(req);
    expect(res.status).toBe(201);

    const created = await res.json();
    expect(created.id).toBeDefined();
    expect(created.fullName).toBe(testDriverName);
    expect(created.phone).toBe(testPhone);
    expect(created.assignedTruckId).toBe(testTruckId);
    expect(created.assignedTruck?.unitNumber).toBe(testUnitNumber);
    createdDriverId = created.id;

    // Direct database verification
    const inDb = await prisma.driver.findUnique({
      where: { id: created.id },
      include: { assignedTruck: true },
    });
    expect(inDb).not.toBeNull();
    expect(inDb?.fullName).toBe(testDriverName);
    expect(inDb?.assignedTruck?.unitNumber).toBe(testUnitNumber);
  });

  it("should load the persisted driver via GET /api/drivers (simulating browser refresh)", async () => {
    const req = new NextRequest("http://localhost:3000/api/drivers");
    const res = await getDrivers(req);
    expect(res.status).toBe(200);

    const drivers = await res.json();
    expect(Array.isArray(drivers)).toBe(true);

    const match = drivers.find((d: any) => d.id === createdDriverId);
    expect(match).toBeDefined();
    expect(match.fullName).toBe(testDriverName);
    expect(match.assignedTruck?.unitNumber).toBe(testUnitNumber);
    expect(match.licenseVerified).toBe(true);
    expect(match.medicalCertVerified).toBe(true);
  });

  it("should update driver profile via PUT /api/drivers/[id] and persist changes", async () => {
    const updatePayload = {
      fullName: `${testDriverName} (Updated)`,
      phone: testPhone,
      homeBase: "Indianapolis, IN",
      notes: "Updated home base",
    };

    const req = new NextRequest(`http://localhost:3000/api/drivers/${createdDriverId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updatePayload),
    });

    const res = await updateDriver(req, { params: { id: createdDriverId } });
    expect(res.status).toBe(200);

    const updated = await res.json();
    expect(updated.fullName).toBe(`${testDriverName} (Updated)`);
    expect(updated.homeBase).toBe("Indianapolis, IN");

    // Direct database check
    const inDb = await prisma.driver.findUnique({
      where: { id: createdDriverId },
    });
    expect(inDb?.fullName).toBe(`${testDriverName} (Updated)`);
    expect(inDb?.homeBase).toBe("Indianapolis, IN");
  });

  it("should delete the persisted driver via DELETE /api/drivers/[id] and verify removal across refresh", async () => {
    const req = new NextRequest(`http://localhost:3000/api/drivers/${createdDriverId}`, {
      method: "DELETE",
    });

    const res = await deleteDriver(req, { params: { id: createdDriverId } });
    expect(res.status).toBe(200);

    // Verify deleted from SQLite
    const inDb = await prisma.driver.findUnique({
      where: { id: createdDriverId },
    });
    expect(inDb).toBeNull();

    // Verify subsequent GET (refresh) does not return deleted driver
    const getReq = new NextRequest("http://localhost:3000/api/drivers");
    const getRes = await getDrivers(getReq);
    const refreshed = await getRes.json();
    const match = refreshed.find((d: any) => d.id === createdDriverId);
    expect(match).toBeUndefined();

    // Cleanup test truck
    await prisma.truck.delete({ where: { id: testTruckId } });
  });
});
