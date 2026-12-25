import { NextRequest, NextResponse } from 'next/server';
import { getAuthorizedOrgId } from '@/lib/auth/session';
import { executeApprovedSend } from '@/lib/email/sending';
import { enforceRateLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  // Rate limiting defense for outbound broker email transmissions (20 sends/min per IP)
  const rateLimitResponse = enforceRateLimit(req, {
    maxRequests: 20,
    windowMs: 60 * 1000,
    endpointName: 'email-send',
  });
  if (rateLimitResponse) return rateLimitResponse;

  try {
    const orgId = await getAuthorizedOrgId();
    const body = await req.json();

    const { approvalTicket, bodyText, loadId, contactId, threadId, inReplyTo, userId } = body;

    if (!approvalTicket || !bodyText) {
      return NextResponse.json(
        { error: 'approvalTicket and bodyText are required for explicit confirmation' },
        { status: 400 }
      );
    }

    const result = await executeApprovedSend({
      organizationId: orgId,
      userId: userId || 'dispatcher',
      approvalTicket,
      bodyText,
      loadId,
      contactId,
      threadId,
      inReplyTo,
    });

    return NextResponse.json({
      success: result.success,
      messageId: result.messageId,
      providerMessageId: result.providerMessageId,
      deliveryStatus: result.deliveryStatus,
      error: result.error,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Send execution failed' },
      { status: 400 }
    );
  }
}
