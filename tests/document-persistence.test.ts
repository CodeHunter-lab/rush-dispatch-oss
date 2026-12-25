import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { GET as getDocuments, POST as createDocument } from "../app/api/documents/route";
import { GET as getDocument, PUT as updateDocument, DELETE as deleteDocument } from "../app/api/documents/[id]/route";
import { POST as createLoad } from "../app/api/loads/route";
import { prisma } from "../lib/prisma";

describe("Document Metadata & Verification Persistence Tests", () => {
  let createdDocId: string;
  let testLoadId: string;
  const testRefNumber = `DOC-LD-${Date.now()}`;
  const testDocTitle = `Signed_RateCon_${Date.now()}.pdf`;

  it("should create document metadata linked to a load via POST /api/documents", async () => {
    // 1. Create test load
    const loadReq = new NextRequest("http://localhost:3000/api/loads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        refNumber: testRefNumber,
        brokerName: "Doc Broker",
        brokerageCompany: "Document Logistics LLC",
        originCity: "Nashville",
        originState: "TN",
        destinationCity: "Atlanta",
        destinationState: "GA",
        pickupDate: "2026-10-25",
        deliveryDate: "2026-10-26",
        equipmentRequired: "REEFER",
        weightLbs: 36000,
        loadedMiles: 250,
        offeredRate: 1100,
      }),
    });
    const loadRes = await createLoad(loadReq);
    expect(loadRes.status).toBe(201);
    const loadData = await loadRes.json();
    testLoadId = loadData.id;

    // 2. Create document metadata
    const docReq = new NextRequest("http://localhost:3000/api/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: testDocTitle,
        category: "RATE_CON",
        loadId: testLoadId,
        verificationStatus: "VERIFIED",
        notes: "Countersigned rate agreement with detention clause",
      }),
    });

    const docRes = await createDocument(docReq);
    expect(docRes.status).toBe(201);

    const doc = await docRes.json();
    expect(doc.id).toBeDefined();
    expect(doc.title).toBe(testDocTitle);
    expect(doc.category).toBe("RATE_CON");
    expect(doc.verificationStatus).toBe("VERIFIED");
    expect(doc.loadId).toBe(testLoadId);
    expect(doc.load?.refNumber).toBe(testRefNumber);
    createdDocId = doc.id;

    // Direct SQLite check
    const inDb = await prisma.document.findUnique({
      where: { id: doc.id },
      include: { load: true },
    });
    expect(inDb).not.toBeNull();
    expect(inDb?.title).toBe(testDocTitle);
    expect(inDb?.load?.refNumber).toBe(testRefNumber);
  });

  it("should retrieve documents via GET /api/documents with category filtering", async () => {
    const req = new NextRequest("http://localhost:3000/api/documents?category=RATE_CON");
    const res = await getDocuments(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    const docs = Array.isArray(data) ? data : data.documents;
    expect(Array.isArray(docs)).toBe(true);

    const match = docs.find((d: any) => d.id === createdDocId);
    expect(match).toBeDefined();
    expect(match.title).toBe(testDocTitle);
    expect(match.category).toBe("RATE_CON");
  });

  it("should update document verification status via PUT /api/documents/[id]", async () => {
    const req = new NextRequest(`http://localhost:3000/api/documents/${createdDocId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        verificationStatus: "UNVERIFIED",
        notes: "Pending signature verification by supervisor",
      }),
    });

    const res = await updateDocument(req, { params: { id: createdDocId } });
    expect(res.status).toBe(200);

    const updated = await res.json();
    expect(updated.verificationStatus).toBe("UNVERIFIED");
    expect(updated.notes).toBe("Pending signature verification by supervisor");

    const inDb = await prisma.document.findUnique({ where: { id: createdDocId } });
    expect(inDb?.verificationStatus).toBe("UNVERIFIED");
  });

  it("should isolate document metadata across different organizations", async () => {
    const foreignOrg = await prisma.organization.create({
      data: {
        name: `Foreign Org ${Date.now()}`,
        slug: `foreign-doc-org-${Date.now()}`,
      },
    });

    const foreignDoc = await prisma.document.create({
      data: {
        organizationId: foreignOrg.id,
        title: "Confidential_Foreign_RateCon.pdf",
        category: "RATE_CON",
        fileName: "confidential.pdf",
        fileUrl: "/docs/confidential.pdf",
      },
    });

    // Default org cannot read foreign document
    const req = new NextRequest("http://localhost:3000/api/documents");
    const res = await getDocuments(req);
    const data = await res.json();
    const docs = Array.isArray(data) ? data : data.documents;

    const leaked = docs.find((d: any) => d.id === foreignDoc.id);
    expect(leaked).toBeUndefined();

    // Default org cannot delete foreign document
    const deleteReq = new NextRequest(`http://localhost:3000/api/documents/${foreignDoc.id}`, {
      method: "DELETE",
    });
    const deleteRes = await deleteDocument(deleteReq, { params: { id: foreignDoc.id } });
    expect(deleteRes.status).toBe(404);
  });

  it("should delete document via DELETE /api/documents/[id]", async () => {
    const req = new NextRequest(`http://localhost:3000/api/documents/${createdDocId}`, {
      method: "DELETE",
    });

    const res = await deleteDocument(req, { params: { id: createdDocId } });
    expect(res.status).toBe(200);

    const inDb = await prisma.document.findUnique({ where: { id: createdDocId } });
    expect(inDb).toBeNull();
  });
});
