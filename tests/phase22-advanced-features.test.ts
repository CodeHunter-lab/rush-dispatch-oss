import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSessionToken } from "@/lib/auth/session";
import { sanitizeCsvCell, toCsv } from "@/lib/utils/csv";
import { GET as getAuditLogs } from "@/app/api/audit-logs/route";
import { GET as getNotifications } from "@/app/api/notifications/route";
import { GET as globalSearch } from "@/app/api/search/route";

describe("Phase 22 — Audit Logs, Notifications, Global Search & Safe CSV", () => {
  let orgAId: string;
  let orgBId: string;
  let tokenA: string;
  let tokenB: string;

  const makeReq = (url: string, token: string) =>
    new NextRequest(url, {
      headers: { authorization: `Bearer ${token}` },
    });

  beforeAll(async () => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const orgA = await prisma.organization.create({
      data: { name: `P22 Org A ${suffix}`, slug: `p22-a-${suffix}` },
    });
    const orgB = await prisma.organization.create({
      data: { name: `P22 Org B ${suffix}`, slug: `p22-b-${suffix}` },
    });
    orgAId = orgA.id;
    orgBId = orgB.id;

    const uA = await prisma.user.create({
      data: {
        name: "P22 User A",
        email: `p22-a-${suffix}@example.invalid`,
        passwordHash: "hash-a",
        role: "ADMIN",
        memberships: { create: { organizationId: orgAId, role: "ADMIN" } },
      },
    });
    const uB = await prisma.user.create({
      data: {
        name: "P22 User B",
        email: `p22-b-${suffix}@example.invalid`,
        passwordHash: "hash-b",
        role: "ADMIN",
        memberships: { create: { organizationId: orgBId, role: "ADMIN" } },
      },
    });
    tokenA = createSessionToken(uA.id, orgAId);
    tokenB = createSessionToken(uB.id, orgBId);

    await prisma.load.create({
      data: {
        organizationId: orgAId,
        refNumber: `P22-SEARCH-${suffix}`,
        brokerName: "Alpha Broker",
        brokerageCompany: "Alpha Logistics",
        rawListingText: "Test",
        originCity: "Chicago",
        originState: "IL",
        destinationCity: "Dallas",
        destinationState: "TX",
        pickupDate: "2026-12-01",
        deliveryDate: "2026-12-02",
        equipmentRequired: "DRY_VAN",
        commodity: "Freight",
        weightLbs: 40000,
        loadedMiles: 900,
        offeredRate: 2500,
        status: "UNDER_REVIEW",
      },
    });

    await prisma.auditEvent.create({
      data: {
        organizationId: orgAId,
        userId: uA.id,
        entityType: "LOAD",
        entityId: `P22-ENT-${suffix}`,
        action: "CREATE",
        detailsJson: JSON.stringify({ note: "Phase 22 audit check" }),
      },
    });
  });

  afterAll(async () => {
    await prisma.auditEvent.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await prisma.load.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await prisma.membership.deleteMany({ where: { organizationId: { in: [orgAId, orgBId] } } });
    await prisma.user.deleteMany({ where: { email: { contains: "p22-" } } });
    await prisma.organization.deleteMany({ where: { id: { in: [orgAId, orgBId] } } });
  });

  it("CSV helper neutralizes formula injection payloads", () => {
    expect(sanitizeCsvCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(sanitizeCsvCell("+1234")).toBe("'+1234");
    expect(sanitizeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    const csv = toCsv(["Col1", "Col2"], [["Safe, Value", "=1+1"]]);
    expect(csv).toContain('"Safe, Value"');
    expect(csv).toContain("'=1+1");
  });

  it("Audit logs API enforces tenant isolation and exports CSV", async () => {
    const resA = await getAuditLogs(makeReq("http://localhost:3000/api/audit-logs", tokenA));
    expect(resA.status).toBe(200);
    const logsA = await resA.json();
    expect(logsA.length).toBeGreaterThanOrEqual(1);

    const resB = await getAuditLogs(makeReq("http://localhost:3000/api/audit-logs", tokenB));
    const logsB = await resB.json();
    expect(logsB.length).toBe(0);

    const csvRes = await getAuditLogs(makeReq("http://localhost:3000/api/audit-logs?format=csv", tokenA));
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
    const text = await csvRes.text();
    expect(text).toContain("Timestamp,Entity Type,Entity ID,Action,Actor,Details");
  });

  it("Notifications API returns org-scoped operational alerts", async () => {
    const resA = await getNotifications(makeReq("http://localhost:3000/api/notifications", tokenA));
    expect(resA.status).toBe(200);
    const bodyA = await resA.json();
    expect(bodyA.count).toBeGreaterThanOrEqual(1);

    const resB = await getNotifications(makeReq("http://localhost:3000/api/notifications", tokenB));
    const bodyB = await resB.json();
    expect(bodyB.count).toBe(0);
  });

  it("Global search API matches org records and blocks cross-tenant leakage", async () => {
    const resA = await globalSearch(makeReq("http://localhost:3000/api/search?q=P22-SEARCH", tokenA));
    expect(resA.status).toBe(200);
    const dataA = await resA.json();
    expect(dataA.results.length).toBe(1);
    expect(dataA.results[0].type).toBe("LOAD");

    const resB = await globalSearch(makeReq("http://localhost:3000/api/search?q=P22-SEARCH", tokenB));
    const dataB = await resB.json();
    expect(dataB.results.length).toBe(0);
  });
});
