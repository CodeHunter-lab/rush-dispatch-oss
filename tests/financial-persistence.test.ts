import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { GET as getInvoices, POST as createInvoice } from "../app/api/financials/invoices/route";
import { GET as getInvoice, PUT as updateInvoice, DELETE as deleteInvoice } from "../app/api/financials/invoices/[id]/route";
import { GET as getTransactions, POST as createTransaction } from "../app/api/financials/transactions/route";
import { POST as createLoad } from "../app/api/loads/route";
import { prisma } from "../lib/prisma";

describe("Financials & Invoicing Persistence & Currency Tests", () => {
  let createdInvoiceId: string;
  let testLoadId: string;
  const testRefNumber = `FIN-LD-${Date.now()}`;
  const testInvoiceNum = `INV-TEST-${Date.now()}`;
  const testAmount = 2450.50;

  it("should create invoice linked to load and advance load status to INVOICED atomically", async () => {
    // 1. Create completed test load
    const loadReq = new NextRequest("http://localhost:3000/api/loads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        refNumber: testRefNumber,
        brokerName: "Finance Broker",
        brokerageCompany: "Midwest Freight Partners",
        originCity: "Indianapolis",
        originState: "IN",
        destinationCity: "Columbus",
        destinationState: "OH",
        pickupDate: "2026-10-27",
        deliveryDate: "2026-10-28",
        equipmentRequired: "DRY_VAN",
        weightLbs: 34000,
        loadedMiles: 175,
        offeredRate: testAmount,
        status: "DELIVERED",
      }),
    });
    const loadRes = await createLoad(loadReq);
    expect(loadRes.status).toBe(201);
    const loadData = await loadRes.json();
    testLoadId = loadData.id;

    // 2. Create invoice linked to load
    const invReq = new NextRequest("http://localhost:3000/api/financials/invoices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invoiceNumber: testInvoiceNum,
        customerName: "Midwest Freight Partners",
        loadId: testLoadId,
        amount: testAmount,
        issueDate: "2026-10-28",
        dueDate: "2026-11-27",
        notes: "Clean delivery signed BOL attached",
      }),
    });

    const invRes = await createInvoice(invReq);
    expect(invRes.status).toBe(201);

    const inv = await invRes.json();
    expect(inv.id).toBeDefined();
    expect(inv.invoiceNumber).toBe(testInvoiceNum);
    expect(inv.amount).toBe(testAmount);
    expect(inv.loadId).toBe(testLoadId);
    createdInvoiceId = inv.id;

    // Verify load status advanced to INVOICED
    const loadInDb = await prisma.load.findUnique({ where: { id: testLoadId } });
    expect(loadInDb?.status).toBe("INVOICED");
  });

  it("should perform factoring fee calculations accurately without floating-point anomalies", () => {
    const gross = 2450.50;
    const feePct = 3.0;
    // Accurate rounding to 2 decimal places
    const net = Math.round(gross * (1 - feePct / 100) * 100) / 100;
    expect(net).toBe(2376.99); // 2450.50 * 0.97 = 2376.985 -> 2376.99
    expect(Number.isFinite(net)).toBe(true);
  });

  it("should retrieve invoices via GET /api/financials/invoices", async () => {
    const req = new NextRequest("http://localhost:3000/api/financials/invoices");
    const res = await getInvoices(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    const invoices = Array.isArray(data) ? data : data.invoices;
    expect(Array.isArray(invoices)).toBe(true);

    const match = invoices.find((i: any) => i.id === createdInvoiceId);
    expect(match).toBeDefined();
    expect(match.invoiceNumber).toBe(testInvoiceNum);
    expect(match.load?.refNumber).toBe(testRefNumber);
  });

  it("should record financial transaction and update invoice to PAID upon full settlement", async () => {
    // Record revenue payment transaction
    const transReq = new NextRequest("http://localhost:3000/api/financials/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invoiceId: createdInvoiceId,
        loadId: testLoadId,
        type: "REVENUE",
        category: "FREIGHT_PAYMENT",
        amount: testAmount,
        description: `Full payment for Invoice #${testInvoiceNum}`,
        transactionDate: "2026-10-30",
      }),
    });

    const transRes = await createTransaction(transReq);
    expect(transRes.status).toBe(201);

    const trans = await transRes.json();
    expect(trans.id).toBeDefined();
    expect(trans.type).toBe("REVENUE");
    expect(trans.amount).toBe(testAmount);

    // Verify invoice auto-transitioned to PAID
    const invInDb = await prisma.invoice.findUnique({ where: { id: createdInvoiceId } });
    expect(invInDb?.status).toBe("PAID");

    // Verify load auto-transitioned to PAID
    const loadInDb = await prisma.load.findUnique({ where: { id: testLoadId } });
    expect(loadInDb?.status).toBe("PAID");
  });

  it("should update invoice status via PUT /api/financials/invoices/[id]", async () => {
    const req = new NextRequest(`http://localhost:3000/api/financials/invoices/${createdInvoiceId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        notes: "Settled via RTS factoring portal",
      }),
    });

    const res = await updateInvoice(req, { params: { id: createdInvoiceId } });
    expect(res.status).toBe(200);

    const updated = await res.json();
    expect(updated.notes).toBe("Settled via RTS factoring portal");
  });

  it("should isolate financial invoices between organizations", async () => {
    const foreignOrg = await prisma.organization.create({
      data: {
        name: `Foreign Org ${Date.now()}`,
        slug: `foreign-fin-org-${Date.now()}`,
      },
    });

    const foreignInv = await prisma.invoice.create({
      data: {
        organizationId: foreignOrg.id,
        invoiceNumber: `FOR-INV-${Date.now()}`,
        customerName: "Foreign Broker",
        amount: 5000,
        issueDate: "2026-10-20",
        dueDate: "2026-11-20",
      },
    });

    // Default org cannot see foreign invoice
    const req = new NextRequest("http://localhost:3000/api/financials/invoices");
    const res = await getInvoices(req);
    const data = await res.json();
    const invoices = Array.isArray(data) ? data : data.invoices;

    const leaked = invoices.find((i: any) => i.id === foreignInv.id);
    expect(leaked).toBeUndefined();

    // Default org cannot delete foreign invoice
    const deleteReq = new NextRequest(`http://localhost:3000/api/financials/invoices/${foreignInv.id}`, {
      method: "DELETE",
    });
    const deleteRes = await deleteInvoice(deleteReq, { params: { id: foreignInv.id } });
    expect(deleteRes.status).toBe(404);
  });

  it("should delete invoice via DELETE /api/financials/invoices/[id]", async () => {
    const req = new NextRequest(`http://localhost:3000/api/financials/invoices/${createdInvoiceId}`, {
      method: "DELETE",
    });

    const res = await deleteInvoice(req, { params: { id: createdInvoiceId } });
    expect(res.status).toBe(200);

    const inDb = await prisma.invoice.findUnique({ where: { id: createdInvoiceId } });
    expect(inDb).toBeNull();
  });
});
