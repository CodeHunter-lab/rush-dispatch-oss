import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { getStorageProvider } from '@/lib/storage';
import { logAuditEvent } from '@/lib/audit/logger';
import { checkFeatureEntitlement } from '@/lib/billing/entitlements';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const formData = await req.formData();

    const file = formData.get('file') as File | null;
    const title = (formData.get('title') as string) || '';
    const category = (formData.get('category') as string) || 'RATE_CON';
    const notes = (formData.get('notes') as string) || null;
    const verificationStatus = (formData.get('verificationStatus') as string) || 'VERIFIED';
    const loadId = (formData.get('loadId') as string) || null;
    const truckId = (formData.get('truckId') as string) || null;
    const driverId = (formData.get('driverId') as string) || null;

    if (!file) {
      return NextResponse.json(
        { error: 'No file provided in form upload' },
        { status: 400 }
      );
    }

    // Phase 9.3: Entitlement limit check for document storage
    const entitlement = await checkFeatureEntitlement(orgId, 'DOCUMENT_STORAGE');
    if (!entitlement.allowed) {
      return NextResponse.json(
        { error: entitlement.reason, code: 'STORAGE_LIMIT_REACHED', limit: entitlement.limit },
        { status: 403 }
      );
    }

    let buffer: Buffer;
    if (typeof (file as any).arrayBuffer === 'function') {
      const arrayBuffer = await (file as any).arrayBuffer();
      buffer = Buffer.from(arrayBuffer);
    } else if (Buffer.isBuffer(file)) {
      buffer = file;
    } else if ((file as any).buffer) {
      buffer = Buffer.from((file as any).buffer);
    } else if (typeof (file as any).text === 'function') {
      buffer = Buffer.from(await (file as any).text(), 'utf8');
    } else {
      buffer = Buffer.from(String(file), 'utf8');
    }

    const originalFilename = (file as any).name || 'document.pdf';
    const declaredMimeType = (file as any).type || 'application/pdf';

    // 1. Upload through security-validated storage provider
    const storage = getStorageProvider();
    const fileId = `doc_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

    const uploadResult = await storage.upload({
      organizationId: orgId,
      fileId,
      originalFilename,
      buffer,
      mimeType: declaredMimeType,
    });

    if (!uploadResult.success) {
      return NextResponse.json(
        { error: uploadResult.error || 'Failed to process file upload' },
        { status: 400 }
      );
    }

    // 2. Persist document metadata to database
    const document = await prisma.document.create({
      data: {
        organizationId: orgId,
        title: title.trim() || uploadResult.fileName,
        category,
        fileName: uploadResult.fileName,
        fileUrl: uploadResult.storageKey,
        fileSize: uploadResult.size,
        mimeType: uploadResult.mimeType,
        verificationStatus,
        notes,
        loadId,
        truckId,
        driverId,
      },
      include: {
        load: { select: { id: true, refNumber: true } },
        truck: { select: { id: true, unitNumber: true } },
        driver: { select: { id: true, fullName: true } },
      },
    });

    // 3. Log security audit event
    await logAuditEvent({
      organizationId: orgId,
      entityType: 'DOCUMENT',
      entityId: document.id,
      action: 'CREATE',
      details: {
        title: document.title,
        fileName: document.fileName,
        fileSize: document.fileSize,
        mimeType: document.mimeType,
        storageKey: uploadResult.storageKey,
      },
    });

    return NextResponse.json(document, { status: 201 });
  } catch (error: any) {
    console.error('Error handling document upload:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to process document upload' },
      { status: 500 }
    );
  }
}
