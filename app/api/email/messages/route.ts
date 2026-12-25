import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthorizedOrgId } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const { searchParams } = new URL(req.url);

    const folder = searchParams.get('folder') || 'INBOX';
    const accountId = searchParams.get('accountId');
    const loadId = searchParams.get('loadId');
    const contactId = searchParams.get('contactId');
    const search = searchParams.get('search');
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '25', 10)));
    const skip = (page - 1) * limit;

    const where: any = { organizationId: orgId };

    if (folder && folder !== 'ALL') {
      where.folder = folder;
    }
    if (accountId) {
      where.accountId = accountId;
    }
    if (loadId) {
      where.loadId = loadId;
    }
    if (contactId) {
      where.contactId = contactId;
    }
    if (search) {
      where.OR = [
        { subject: { contains: search } },
        { fromAddress: { contains: search } },
        { snippet: { contains: search } },
        { toAddresses: { contains: search } },
      ];
    }

    const [total, messages] = await Promise.all([
      prisma.emailMessage.count({ where }),
      prisma.emailMessage.findMany({
        where,
        select: {
          id: true,
          organizationId: true,
          accountId: true,
          providerMessageId: true,
          providerThreadId: true,
          folder: true,
          direction: true,
          fromAddress: true,
          fromName: true,
          toAddresses: true,
          ccAddresses: true,
          subject: true,
          snippet: true,
          receivedAt: true,
          sentAt: true,
          isRead: true,
          deliveryStatus: true,
          replyStatus: true,
          aiSentiment: true,
          loadId: true,
          contactId: true,
          createdAt: true,
          account: {
            select: {
              emailAddress: true,
              displayName: true,
              provider: true,
            },
          },
          load: {
            select: {
              id: true,
              refNumber: true,
              originCity: true,
              originState: true,
              destinationCity: true,
              destinationState: true,
            },
          },
          contact: {
            select: {
              id: true,
              name: true,
              company: true,
            },
          },
        },
        orderBy: [{ receivedAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
    ]);

    return NextResponse.json({
      messages,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to list email messages' },
      { status: 500 }
    );
  }
}
