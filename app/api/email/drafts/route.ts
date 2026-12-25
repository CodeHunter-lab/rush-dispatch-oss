import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const body = await req.json();

    const { accountId, toAddresses, subject, bodyText, loadId, contactId } = body;

    if (!accountId || !bodyText) {
      return NextResponse.json(
        { error: 'accountId and bodyText are required' },
        { status: 400 }
      );
    }

    const draft = await prisma.emailMessage.create({
      data: {
        organizationId: orgId,
        accountId,
        providerMessageId: `draft_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        folder: 'DRAFTS',
        direction: 'OUTBOUND',
        fromAddress: 'draft@rushdispatch.com',
        toAddresses: Array.isArray(toAddresses) ? toAddresses.join(', ') : (toAddresses || ''),
        subject: subject || '(Draft - No Subject)',
        snippet: bodyText.substring(0, 100),
        bodyText,
        deliveryStatus: 'DRAFT',
        replyStatus: 'NO_REPLY_YET',
        loadId: loadId || null,
        contactId: contactId || null,
        isRead: true,
      },
    });

    return NextResponse.json({
      success: true,
      draft,
    }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to save draft' },
      { status: 500 }
    );
  }
}
