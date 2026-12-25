import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";
import { z } from "zod";

export const dynamic = "force-dynamic";

const createContactSchema = z.object({
  name: z.string().min(1, "Name is required"),
  company: z.string().min(1, "Company is required"),
  role: z.string().default("Broker Rep"),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().optional(),
  notes: z.string().optional(),
  rating: z.coerce.number().min(1).max(5).default(5),
});

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search");

    const where: any = { organizationId: orgId };
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { company: { contains: search } },
        { role: { contains: search } },
        { email: { contains: search } },
        { phone: { contains: search } },
      ];
    }

    const contacts = await prisma.contact.findMany({
      where,
      include: { communications: { orderBy: { createdAt: "desc" }, take: 5 } },
      orderBy: { name: "asc" },
    });
    return NextResponse.json(contacts);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch contacts" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const body = await req.json();
    const validated = createContactSchema.parse(body);

    const contact = await prisma.contact.create({
      data: {
        organizationId: orgId,
        name: validated.name,
        company: validated.company,
        role: validated.role,
        email: validated.email || null,
        phone: validated.phone || null,
        notes: validated.notes || null,
        rating: validated.rating,
      },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "CONTACT",
      entityId: contact.id,
      action: "CREATE",
      details: { name: contact.name, company: contact.company },
    });

    return NextResponse.json(contact, { status: 201 });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to create contact" }, { status: 500 });
  }
}
