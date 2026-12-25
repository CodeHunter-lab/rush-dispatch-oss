import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { z } from "zod";

export const dynamic = "force-dynamic";

const createDocumentSchema = z.object({
  title: z.string().min(1, "Title is required"),
  category: z.string().default("RATE_CON"),
  fileName: z.string().optional(),
  fileUrl: z.string().optional(),
  fileSize: z.coerce.number().max(15 * 1024 * 1024, "File size exceeds 15 MB maximum").default(256000),
  mimeType: z.string().default("application/pdf"),
  verificationStatus: z.string().default("VERIFIED"),
  notes: z.string().optional().nullable(),
  loadId: z.string().optional().nullable(),
  truckId: z.string().optional().nullable(),
  driverId: z.string().optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category");
    const loadId = searchParams.get("loadId");
    const search = searchParams.get("search");

    const where: any = { organizationId: orgId };
    if (category && category !== "ALL") where.category = category;
    if (loadId) where.loadId = loadId;
    if (search) {
      where.OR = [
        { title: { contains: search } },
        { fileName: { contains: search } },
        { notes: { contains: search } },
      ];
    }

    const documents = await prisma.document.findMany({
      where,
      include: {
        load: { select: { id: true, refNumber: true } },
        truck: { select: { id: true, unitNumber: true } },
        driver: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(documents);
  } catch (error) {
    console.error("Error fetching documents:", error);
    return NextResponse.json({ error: "Failed to fetch documents" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  // Rate limiting defense for document creation/upload (30 requests/min per IP)
  const rateLimitResponse = enforceRateLimit(req, {
    maxRequests: 30,
    windowMs: 60 * 1000,
    endpointName: "documents-api",
  });
  if (rateLimitResponse) return rateLimitResponse;

  try {
    const orgId = await getAuthorizedOrgId();
    const body = await req.json();
    const validated = createDocumentSchema.parse(body);

    const fileName = validated.fileName || validated.title;
    const fileUrl = validated.fileUrl || `/documents/metadata/${Date.now()}_${encodeURIComponent(fileName)}`;

    const document = await prisma.document.create({
      data: {
        organizationId: orgId,
        title: validated.title,
        category: validated.category,
        fileName,
        fileUrl,
        fileSize: validated.fileSize,
        mimeType: validated.mimeType,
        verificationStatus: validated.verificationStatus,
        notes: validated.notes || null,
        loadId: validated.loadId || null,
        truckId: validated.truckId || null,
        driverId: validated.driverId || null,
      },
      include: {
        load: { select: { id: true, refNumber: true } },
        truck: { select: { id: true, unitNumber: true } },
      },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "DOCUMENT",
      entityId: document.id,
      action: "CREATE",
      details: { title: document.title, category: document.category },
    });

    return NextResponse.json(document, { status: 201 });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    console.error("Error creating document:", error);
    return NextResponse.json({ error: "Failed to create document" }, { status: 500 });
  }
}
