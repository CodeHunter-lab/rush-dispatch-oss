import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId();

    const message = await prisma.emailMessage.findFirst({
      where: { id: params.id, organizationId: orgId },
      include: {
        account: {
          select: {
            id: true,
            emailAddress: true,
            displayName: true,
            provider: true,
          },
        },
        load: {
          select: {
            id: true,
            refNumber: true,
            commodity: true,
            originCity: true,
            originState: true,
            destinationCity: true,
            destinationState: true,
            offeredRate: true,
            status: true,
          },
        },
        contact: {
          select: {
            id: true,
            name: true,
            company: true,
            email: true,
            phone: true,
          },
        },
      },
    });

    if (!message) {
      return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    // If message is part of a thread, fetch sibling messages in the thread
    let threadMessages: any[] = [];
    if (message.providerThreadId) {
      threadMessages = await prisma.emailMessage.findMany({
        where: {
          organizationId: orgId,
          providerThreadId: message.providerThreadId,
          id: { not: message.id },
        },
        select: {
          id: true,
          fromAddress: true,
          fromName: true,
          toAddresses: true,
          subject: true,
          snippet: true,
          bodyText: true,
          receivedAt: true,
          sentAt: true,
          direction: true,
        },
        orderBy: { receivedAt: 'asc' },
      });
    }

    return NextResponse.json({
      message,
      threadMessages,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to fetch email message' },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const orgId = await getAuthorizedOrgId();
    const body = await req.json();

    const existing = await prisma.emailMessage.findFirst({
      where: { id: params.id, organizationId: orgId },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    const updated = await prisma.emailMessage.update({
      where: { id: params.id },
      data: {
        isRead: body.isRead !== undefined ? Boolean(body.isRead) : existing.isRead,
        replyStatus: body.replyStatus || existing.replyStatus,
        loadId: body.loadId !== undefined ? body.loadId : existing.loadId,
        contactId: body.contactId !== undefined ? body.contactId : existing.contactId,
      },
    });

    return NextResponse.json({ success: true, message: updated });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to update email message' },
      { status: 500 }
    );
  }
}
