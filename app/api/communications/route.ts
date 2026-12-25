import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";
import { z } from "zod";

export const dynamic = "force-dynamic";

const createCommunicationSchema = z.object({
  contactId: z.string().optional().nullable(),
  loadId: z.string().optional().nullable(),
  channel: z.enum(["PHONE", "EMAIL", "DAT_MSG", "SMS"]).default("EMAIL"),
  contactPerson: z.string().min(1, "Contact person is required"),
  summary: z.string().min(1, "Message content / summary is required"),
  outcome: z.string().optional().nullable(),
  agreedTerms: z.string().optional().nullable(),
  nextFollowUpDate: z.string().optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const { searchParams } = new URL(req.url);
    const contactId = searchParams.get("contactId");
    const loadId = searchParams.get("loadId");
    const limit = parseInt(searchParams.get("limit") || "50", 10);

    const where: any = { organizationId: orgId };
    if (contactId) where.contactId = contactId;
    if (loadId) where.loadId = loadId;

    const communications = await prisma.communicationRecord.findMany({
      where,
      include: {
        contact: true,
      },
      orderBy: { createdAt: "desc" },
      take: Math.min(100, Math.max(1, limit)),
    });

    return NextResponse.json(communications);
  } catch (error: any) {
    if (error?.message?.includes("Unauthorized")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(
      { error: "Failed to fetch communication records" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const body = await req.json();
    const validated = createCommunicationSchema.parse(body);

    // Verify contact belongs to same organization if contactId is supplied
    if (validated.contactId) {
      const contact = await prisma.contact.findFirst({
        where: { id: validated.contactId, organizationId: orgId },
      });
      if (!contact) {
        return NextResponse.json(
          { error: "Referenced contact not found in authorized organization" },
          { status: 404 }
        );
      }
    }

    // Verify load belongs to same organization if loadId is supplied
    if (validated.loadId) {
      const load = await prisma.load.findFirst({
        where: { id: validated.loadId, organizationId: orgId },
      });
      if (!load) {
        return NextResponse.json(
          { error: "Referenced load not found in authorized organization" },
          { status: 404 }
        );
      }
    }

    const record = await prisma.communicationRecord.create({
      data: {
        organizationId: orgId,
        contactId: validated.contactId || null,
        loadId: validated.loadId || null,
        channel: validated.channel,
        contactPerson: validated.contactPerson,
        summary: validated.summary,
        outcome: validated.outcome || "DRAFT_SAVED",
        agreedTerms: validated.agreedTerms || null,
        nextFollowUpDate: validated.nextFollowUpDate || null,
      },
      include: {
        contact: true,
      },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "COMMUNICATION",
      entityId: record.id,
      action: "CREATE",
      details: {
        channel: record.channel,
        contactPerson: record.contactPerson,
        contactId: record.contactId,
        loadId: record.loadId,
      },
    });

    return NextResponse.json(record, { status: 201 });
  } catch (error: any) {
    if (error?.message?.includes("Unauthorized")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.errors[0]?.message },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: "Failed to save communication record" },
      { status: 500 }
    );
  }
}
