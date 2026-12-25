import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { GET as getContacts, POST as createContact } from "../app/api/contacts/route";
import { GET as getContact, PUT as updateContact, DELETE as deleteContact } from "../app/api/contacts/[id]/route";
import { prisma } from "../lib/prisma";

describe("Contact / Broker CRM Persistence & Multi-Tenant Tests", () => {
  let createdContactId: string;
  const testName = `Broker Rep ${Date.now()}`;
  const testCompany = `Freight Dynamics ${Date.now()}`;

  it("should create a broker contact via POST /api/contacts and persist to SQLite", async () => {
    const payload = {
      name: testName,
      company: testCompany,
      role: "Senior Freight Broker",
      email: "rep@freightdynamics.com",
      phone: "555-432-1000",
      notes: "Quick pay available, approved Midwest carrier",
      rating: 5,
    };

    const req = new NextRequest("http://localhost:3000/api/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const res = await createContact(req);
    expect(res.status).toBe(201);

    const contact = await res.json();
    expect(contact.id).toBeDefined();
    expect(contact.name).toBe(testName);
    expect(contact.company).toBe(testCompany);
    expect(contact.rating).toBe(5);
    createdContactId = contact.id;

    // Verify in SQLite directly
    const inDb = await prisma.contact.findUnique({
      where: { id: contact.id },
    });
    expect(inDb).not.toBeNull();
    expect(inDb?.name).toBe(testName);
    expect(inDb?.company).toBe(testCompany);
  });

  it("should retrieve contacts via GET /api/contacts including search filtering", async () => {
    // 1. All contacts
    const req = new NextRequest("http://localhost:3000/api/contacts");
    const res = await getContacts(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    const contacts = Array.isArray(data) ? data : data.contacts;
    const match = contacts.find((c: any) => c.id === createdContactId);
    expect(match).toBeDefined();
    expect(match.name).toBe(testName);

    // 2. Search filtering
    const searchReq = new NextRequest(`http://localhost:3000/api/contacts?search=${encodeURIComponent(testCompany)}`);
    const searchRes = await getContacts(searchReq);
    const searchData = await searchRes.json();
    const searchContacts = Array.isArray(searchData) ? searchData : searchData.contacts;
    expect(searchContacts.some((c: any) => c.id === createdContactId)).toBe(true);
  });

  it("should update broker contact via PUT /api/contacts/[id]", async () => {
    const updatePayload = {
      name: `${testName} (VP)`,
      company: testCompany,
      role: "Vice President Logistics",
      rating: 4,
      notes: "Updated negotiation notes",
    };

    const req = new NextRequest(`http://localhost:3000/api/contacts/${createdContactId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updatePayload),
    });

    const res = await updateContact(req, { params: { id: createdContactId } });
    expect(res.status).toBe(200);

    const updated = await res.json();
    expect(updated.name).toBe(`${testName} (VP)`);
    expect(updated.role).toBe("Vice President Logistics");
    expect(updated.rating).toBe(4);

    const inDb = await prisma.contact.findUnique({ where: { id: createdContactId } });
    expect(inDb?.rating).toBe(4);
  });

  it("should isolate contacts between different organizations (multi-tenant boundary)", async () => {
    // Foreign org
    const foreignOrg = await prisma.organization.create({
      data: {
        name: `Foreign Org ${Date.now()}`,
        slug: `foreign-contact-org-${Date.now()}`,
      },
    });

    const foreignContact = await prisma.contact.create({
      data: {
        organizationId: foreignOrg.id,
        name: "Secret Foreign Broker",
        company: "Foreign Brokerage Inc",
        role: "Agent",
      },
    });

    // Default org context cannot see foreign contact
    const req = new NextRequest("http://localhost:3000/api/contacts");
    const res = await getContacts(req);
    const data = await res.json();
    const contacts = Array.isArray(data) ? data : data.contacts;

    const leaked = contacts.find((c: any) => c.id === foreignContact.id);
    expect(leaked).toBeUndefined();

    // Default org cannot delete foreign contact
    const deleteReq = new NextRequest(`http://localhost:3000/api/contacts/${foreignContact.id}`, {
      method: "DELETE",
    });
    const deleteRes = await deleteContact(deleteReq, { params: { id: foreignContact.id } });
    expect(deleteRes.status).toBe(404);
  });

  it("should delete broker contact via DELETE /api/contacts/[id]", async () => {
    const req = new NextRequest(`http://localhost:3000/api/contacts/${createdContactId}`, {
      method: "DELETE",
    });

    const res = await deleteContact(req, { params: { id: createdContactId } });
    expect(res.status).toBe(200);

    const inDb = await prisma.contact.findUnique({ where: { id: createdContactId } });
    expect(inDb).toBeNull();
  });
});
