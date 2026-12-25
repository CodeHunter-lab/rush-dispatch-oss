import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthorizedOrgId } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit/logger";
import { z } from "zod";

const updateDocumentSchema = z.object({
  title: z.string().min(1).optional(),
  category: z.string().optional(),
  verificationStatus: z.string().optional(),
  notes: z.string().optional().nullable(),
  loadId: z.string().optional().nullable(),
  truckId: z.string().optional().nullable(),
  driverId: z.string().optional().nullable(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const document = await prisma.document.findFirst({
      where: { id: params.id, organizationId: orgId },
      include: {
        load: true,
        truck: true,
        driver: true,
      },
    });

    if (!document) {
      return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    return NextResponse.json(document);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch document" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);
    const body = await req.json();
    const validated = updateDocumentSchema.parse(body);

    const existing = await prisma.document.findFirst({
      where: { id: params.id, organizationId: orgId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    const updated = await prisma.document.update({
      where: { id: params.id },
      data: {
        title: validated.title ?? existing.title,
        category: validated.category ?? existing.category,
        verificationStatus: validated.verificationStatus ?? existing.verificationStatus,
        notes: validated.notes !== undefined ? (validated.notes || null) : existing.notes,
        loadId: validated.loadId !== undefined ? validated.loadId : existing.loadId,
        truckId: validated.truckId !== undefined ? validated.truckId : existing.truckId,
        driverId: validated.driverId !== undefined ? validated.driverId : existing.driverId,
      },
      include: {
        load: { select: { id: true, refNumber: true } },
        truck: { select: { id: true, unitNumber: true } },
      },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "DOCUMENT",
      entityId: updated.id,
      action: "UPDATE",
      details: { title: updated.title, verificationStatus: updated.verificationStatus },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to update document" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId(req);

    const existing = await prisma.document.findFirst({
      where: { id: params.id, organizationId: orgId },
    });

    if (!existing) {
      return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    // Clean up physical storage if present
    if (existing.fileUrl && !existing.fileUrl.startsWith('/documents/metadata/')) {
      try {
        const { getStorageProvider } = await import('@/lib/storage');
        await getStorageProvider().delete(existing.fileUrl, orgId);
      } catch (storageErr) {
        // Log non-fatal storage deletion failure
        console.warn(`Failed to delete storage file for document ${existing.id}:`, storageErr);
      }
    }

    await prisma.document.delete({
      where: { id: params.id },
    });

    await logAuditEvent({
      organizationId: orgId,
      entityType: "DOCUMENT",
      entityId: params.id,
      action: "DELETE",
      details: { title: existing.title },
    });

    return NextResponse.json({ success: true, message: "Document deleted successfully" });
  } catch (error) {
    return NextResponse.json({ error: "Failed to delete document" }, { status: 500 });
  }
}
