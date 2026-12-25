import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSessionToken } from "@/lib/auth/session";
import { GET as getAnalytics } from "@/app/api/analytics/route";
import { GET as getLiveHealth } from "@/app/api/health/live/route";
import { GET as getReadyHealth } from "@/app/api/health/ready/route";
import { POST as assignLoad } from "@/app/api/loads/[id]/assign/route";
import { POST as transitionLoadStatus } from "@/app/api/loads/[id]/status/route";
import { GET as getInvoices, POST as createInvoice } from "@/app/api/financials/invoices/route";
import { PUT as updateInvoice } from "@/app/api/financials/invoices/[id]/route";

describe("Phase 19 — Stability, Bug Fixing & Atomic Transaction Regressions", () => {
  let orgAId: string;
  let orgBId: string;
  let tokenA: string;
  let tokenB: string;
  let truckA1Id: string;
  let truckA2Id: string;
  let driverAId: string;
  let driverBId: string;
  let loadA1Id: string;
  let loadA2Id: string;
  let loadB1Id: string;
  let createdInvoiceId: string;

  const makeReq = (url: string, token: string, method = "GET", body?: any) => {
    const init: RequestInit = {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
    };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
    }
    return new NextRequest(url, init as any);
  };

  beforeAll(async () => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const orgA = await prisma.organization.create({
      data: { name: `P19 Org A ${suffix}`, slug: `p19-org-a-${suffix}` },
    });
    const orgB = await prisma.organization.create({
      data: { name: `P19 Org B ${suffix}`, slug: `p19-org-b-${suffix}` },
    });
    orgAId = orgA.id;
    orgBId = orgB.id;

    const userA = await prisma.user.create({
      data: {
        name: "P19 Admin A",
        email: `p19-a-${suffix}@example.invalid`,
        passwordHash: "test-hash-a",
        role: "ADMIN",
        memberships: { create: { organizationId: orgAId, role: "ADMIN" } },
      },
    });
    const userB = await prisma.user.create({
      data: {
        name: "P19 Admin B",
        email: `p19-b-${suffix}@example.invalid`,
        passwordHash: "test-hash-b",
        role: "ADMIN",
        memberships: { create: { organizationId: orgBId, role: "ADMIN" } },
      },
    });

    tokenA = createSessionToken(userA.id, orgAId);
    tokenB = createSessionToken(userB.id, orgBId);

    const [t1, t2] = await Promise.all([
      prisma.truck.create({
        data: {
          organizationId: orgAId,
          unitNumber: `P19-T1-${suffix}`,
          name: "P19 Unit 1",
          truckType: "Sleeper Tractor",
          equipmentType: "DRY_VAN",
          trailerType: "53ft Dry Van",
          payloadCapacityLbs: 45000,
          currentLocationCity: "Chicago",
          currentLocationState: "IL",
          homeBaseCity: "Chicago",
          homeBaseState: "IL",
          status: "AVAILABLE",
        },
      }),
      prisma.truck.create({
        data: {
          organizationId: orgAId,
          unitNumber: `P19-T2-${suffix}`,
          name: "P19 Unit 2",
          truckType: "Sleeper Tractor",
          equipmentType: "DRY_VAN",
          trailerType: "53ft Dry Van",
          payloadCapacityLbs: 45000,
          currentLocationCity: "Dallas",
          currentLocationState: "TX",
          homeBaseCity: "Dallas",
          homeBaseState: "TX",
          status: "AVAILABLE",
        },
      }),
    ]);
    truckA1Id = t1.id;
    truckA2Id = t2.id;

    const [dA, dB] = await Promise.all([
      prisma.driver.create({
        data: {
          organizationId: orgAId,
          fullName: "P19 Driver A",
          phone: "555-0101",
          homeBase: "Chicago, IL",
          isAvailable: true,
        },
      }),
      prisma.driver.create({
        data: {
          organizationId: orgBId,
          fullName: "P19 Driver B",
          phone: "555-0202",
          homeBase: "Miami, FL",
          isAvailable: true,
        },
      }),
    ]);
    driverAId = dA.id;
    driverBId = dB.id;

    const [lA1, lA2, lB1] = await Promise.all([
      prisma.load.create({
        data: {
          organizationId: orgAId,
          refNumber: `P19-L1-${suffix}`,
          brokerName: "Broker 1",
          brokerageCompany: "P19 Brokerage",
          rawListingText: "Test load 1",
          originCity: "Chicago",
          originState: "IL",
          destinationCity: "Atlanta",
          destinationState: "GA",
          pickupDate: "2026-12-01",
          deliveryDate: "2026-12-02",
          equipmentRequired: "DRY_VAN",
          commodity: "Freight",
          weightLbs: 38000,
          loadedMiles: 700,
          offeredRate: 2100,
          status: "INVOICED",
        },
      }),
      prisma.load.create({
        data: {
          organizationId: orgAId,
          refNumber: `P19-L2-${suffix}`,
          brokerName: "Broker 2",
          brokerageCompany: "P19 Brokerage",
          rawListingText: "Test load 2",
          originCity: "Dallas",
          originState: "TX",
          destinationCity: "Memphis",
          destinationState: "TN",
          pickupDate: "2026-12-01",
          deliveryDate: "2026-12-02",
          equipmentRequired: "DRY_VAN",
          commodity: "Freight",
          weightLbs: 35000,
          loadedMiles: 450,
          offeredRate: 1350,
          status: "UNDER_REVIEW",
        },
      }),
      prisma.load.create({
        data: {
          organizationId: orgBId,
          refNumber: `P19-LB1-${suffix}`,
          brokerName: "Broker B",
          brokerageCompany: "Org B Brokerage",
          rawListingText: "Org B load",
          originCity: "Miami",
          originState: "FL",
          destinationCity: "Orlando",
          destinationState: "FL",
          pickupDate: "2026-12-01",
          deliveryDate: "2026-12-02",
          equipmentRequired: "DRY_VAN",
          commodity: "Freight",
          weightLbs: 30000,
          loadedMiles: 235,
          offeredRate: 900,
          status: "DELIVERED",
        },
      }),
    ]);
    loadA1Id = lA1.id;
    loadA2Id = lA2.id;
    loadB1Id = lB1.id;
  });

  afterAll(async () => {
    await prisma.loadStatusHistory.deleteMany({
      where: { loadId: { in: [loadA1Id, loadA2Id, loadB1Id] } },
    });
    await prisma.invoice.deleteMany({
      where: { organizationId: { in: [orgAId, orgBId] } },
    });
    await prisma.load.deleteMany({
      where: { organizationId: { in: [orgAId, orgBId] } },
    });
    await prisma.driver.deleteMany({
      where: { organizationId: { in: [orgAId, orgBId] } },
    });
    await prisma.truck.deleteMany({
      where: { organizationId: { in: [orgAId, orgBId] } },
    });
    await prisma.membership.deleteMany({
      where: { organizationId: { in: [orgAId, orgBId] } },
    });
    await prisma.user.deleteMany({
      where: { email: { contains: "p19-" } },
    });
    await prisma.organization.deleteMany({
      where: { id: { in: [orgAId, orgBId] } },
    });
  });

  it("D01 & D03: Analytics includes INVOICED loads in booked revenue & averageRpm with explicit req scoping", async () => {
    const req = makeReq("http://localhost:3000/api/analytics", tokenA);
    const res = await getAnalytics(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    // loadA1 is INVOICED ($2100, 700mi); loadA2 is UNDER_REVIEW ($1350, 450mi, not booked)
    // Total loaded miles = 700 + 450 = 1150; Booked revenue = 2100 -> RPM = 2100 / 1150 = 1.83
    expect(data.totalLoads).toBe(2);
    expect(data.totalLoadedMiles).toBe(1150);
    expect(data.averageRpm).toBe(1.83);
  });

  it("D02: Health live and ready endpoints match smoke test contract", async () => {
    const liveRes = await getLiveHealth();
    expect(liveRes.status).toBe(200);
    const liveBody = await liveRes.json();
    expect(liveBody.alive).toBe(true);
    expect(liveBody.timestamp).toBeDefined();

    const readyRes = await getReadyHealth();
    expect([200, 503]).toContain(readyRes.status);
    const readyBody = await readyRes.json();
    expect(typeof readyBody.ready).toBe("boolean");
  });

  it("Assign: Rejects cross-tenant driverId with HTTP 404", async () => {
    const req = makeReq(`http://localhost:3000/api/loads/${loadA2Id}/assign`, tokenA, "POST", {
      truckId: truckA1Id,
      driverId: driverBId,
    });
    const res = await assignLoad(req, { params: { id: loadA2Id } });
    expect(res.status).toBe(404);
  });

  it("Assign: Reassigning load from Truck 1 to Truck 2 atomically releases Truck 1", async () => {
    const req1 = makeReq(`http://localhost:3000/api/loads/${loadA2Id}/assign`, tokenA, "POST", {
      truckId: truckA1Id,
      driverId: driverAId,
    });
    const res1 = await assignLoad(req1, { params: { id: loadA2Id } });
    expect(res1.status).toBe(200);

    let t1 = await prisma.truck.findUnique({ where: { id: truckA1Id } });
    expect(t1?.status).toBe("RESERVED");

    // Now reassign to Truck 2
    const req2 = makeReq(`http://localhost:3000/api/loads/${loadA2Id}/assign`, tokenA, "POST", {
      truckId: truckA2Id,
      driverId: driverAId,
    });
    const res2 = await assignLoad(req2, { params: { id: loadA2Id } });
    expect(res2.status).toBe(200);

    t1 = await prisma.truck.findUnique({ where: { id: truckA1Id } });
    const t2 = await prisma.truck.findUnique({ where: { id: truckA2Id } });
    expect(t1?.status).toBe("AVAILABLE");
    expect(t2?.status).toBe("RESERVED");
  });

  it("Status: Rejects invalid status and atomically syncs truck status on DISPATCHED -> DELIVERED", async () => {
    const badReq = makeReq(`http://localhost:3000/api/loads/${loadA2Id}/status`, tokenA, "POST", {
      status: "INVALID_STAGE",
    });
    const badRes = await transitionLoadStatus(badReq, { params: { id: loadA2Id } });
    expect(badRes.status).toBe(400);

    const dispReq = makeReq(`http://localhost:3000/api/loads/${loadA2Id}/status`, tokenA, "POST", {
      status: "DISPATCHED",
    });
    const dispRes = await transitionLoadStatus(dispReq, { params: { id: loadA2Id } });
    expect(dispRes.status).toBe(200);
    let t2 = await prisma.truck.findUnique({ where: { id: truckA2Id } });
    expect(t2?.status).toBe("DISPATCHED");

    const delivReq = makeReq(`http://localhost:3000/api/loads/${loadA2Id}/status`, tokenA, "POST", {
      status: "DELIVERED",
    });
    const delivRes = await transitionLoadStatus(delivReq, { params: { id: loadA2Id } });
    expect(delivRes.status).toBe(200);
    t2 = await prisma.truck.findUnique({ where: { id: truckA2Id } });
    expect(t2?.status).toBe("AVAILABLE");
  });

  it("Invoices: Rejects cross-tenant loadId, prevents duplicates, and atomically updates load status", async () => {
    // 1. Cross-tenant loadId rejected
    const crossReq = makeReq("http://localhost:3000/api/financials/invoices", tokenA, "POST", {
      loadId: loadB1Id,
      invoiceNumber: `P19-INV-CROSS-${Date.now()}`,
      customerName: "Cross Org",
      amount: 900,
      issueDate: "2026-12-01",
      dueDate: "2026-12-31",
    });
    const crossRes = await createInvoice(crossReq);
    expect(crossRes.status).toBe(404);

    // 2. Valid invoice creation atomically marks load INVOICED
    const invNum = `P19-INV-${Date.now()}`;
    const createReq = makeReq("http://localhost:3000/api/financials/invoices", tokenA, "POST", {
      loadId: loadA2Id,
      invoiceNumber: invNum,
      customerName: "P19 Brokerage",
      amount: 1350,
      issueDate: "2026-12-01",
      dueDate: "2026-12-31",
    });
    const createRes = await createInvoice(createReq);
    expect(createRes.status).toBe(201);
    const inv = await createRes.json();
    createdInvoiceId = inv.id;

    const loadAfterCreate = await prisma.load.findUnique({ where: { id: loadA2Id } });
    expect(loadAfterCreate?.status).toBe("INVOICED");

    // 3. Duplicate invoiceNumber rejected
    const dupRes = await createInvoice(
      makeReq("http://localhost:3000/api/financials/invoices", tokenA, "POST", {
        loadId: loadA2Id,
        invoiceNumber: invNum,
        customerName: "P19 Brokerage",
        amount: 1350,
        issueDate: "2026-12-01",
        dueDate: "2026-12-31",
      })
    );
    expect(dupRes.status).toBe(400);

    // 4. Paying invoice atomically advances load to PAID
    const payReq = makeReq(
      `http://localhost:3000/api/financials/invoices/${createdInvoiceId}`,
      tokenA,
      "PUT",
      { status: "PAID" }
    );
    const payRes = await updateInvoice(payReq, { params: { id: createdInvoiceId } });
    expect(payRes.status).toBe(200);

    const loadAfterPay = await prisma.load.findUnique({ where: { id: loadA2Id } });
    expect(loadAfterPay?.status).toBe("PAID");

    // 5. Tenant B cannot see Tenant A's invoices
    const listBRes = await getInvoices(makeReq("http://localhost:3000/api/financials/invoices", tokenB));
    const listB = await listBRes.json();
    expect(listB.some((i: any) => i.id === createdInvoiceId)).toBe(false);
  });
});
