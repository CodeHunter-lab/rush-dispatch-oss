import { NextRequest, NextResponse } from 'next/server';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { createSendApprovalTicket } from '@/lib/email/sending';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const orgId = await getAuthorizedOrgId();
    const body = await req.json();

    const { accountId, toAddresses, ccAddresses, bccAddresses, subject, bodyText, draftMessageId, userId } = body;

    if (!accountId || !toAddresses || !subject || !bodyText) {
      return NextResponse.json(
        { error: 'Missing required fields: accountId, toAddresses, subject, bodyText' },
        { status: 400 }
      );
    }

    const recipients = Array.isArray(toAddresses) ? toAddresses : [toAddresses];

    const result = await createSendApprovalTicket({
      organizationId: orgId,
      userId: userId || 'dispatcher',
      accountId,
      toAddresses: recipients,
      ccAddresses,
      bccAddresses,
      subject,
      bodyText,
      draftMessageId,
    });

    return NextResponse.json({
      success: true,
      ticket: result,
      message: 'Approval ticket generated. Review message details and confirm explicitly to send.',
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to generate send approval ticket' },
      { status: 400 }
    );
  }
}
