import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";
import { z } from "zod";

const updateContactSchema = z.object({
  name: z.string().min(1, "Name is required").optional(),
  company: z.string().min(1, "Company is required").optional(),
  role: z.string().optional(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  phone: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  rating: z.coerce.number().min(1).max(5).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const contact = await prisma.contact.findFirst({
      where: { id: params.id, organizationId: orgId },
      include: { communications: { orderBy: { createdAt: "desc" } } },
    });

    if (!contact) {
      return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    }

    return NextResponse.json(contact);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch contact" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const body = await req.json();
    const validated = updateContactSchema.parse(body);

    const existing = await prisma.contact.findFirst({
      where: { id: params.id, organizationId: orgId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    }

    const updated = await prisma.contact.update({
      where: { id: params.id },
      data: {
        name: validated.name ?? existing.name,
        company: validated.company ?? existing.company,
        role: validated.role ?? existing.role,
        email: validated.email !== undefined ? (validated.email || null) : existing.email,
        phone: validated.phone !== undefined ? (validated.phone || null) : existing.phone,
        notes: validated.notes !== undefined ? (validated.notes || null) : existing.notes,
        rating: validated.rating ?? existing.rating,
      },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "CONTACT",
      entityId: updated.id,
      action: "UPDATE",
      details: { name: updated.name, company: updated.company },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to update contact" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);

    const existing = await prisma.contact.findFirst({
      where: { id: params.id, organizationId: orgId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    }

    // Clean up communication records
    await prisma.communicationRecord.deleteMany({
      where: { contactId: params.id },
    });

    await prisma.contact.delete({
      where: { id: params.id },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "CONTACT",
      entityId: params.id,
      action: "DELETE",
      details: { name: existing.name, company: existing.company },
    });

    return NextResponse.json({ success: true, message: "Contact deleted successfully" });
  } catch (error) {
    console.error("Error deleting contact:", error);
    return NextResponse.json({ error: "Failed to delete contact" }, { status: 500 });
  }
}
