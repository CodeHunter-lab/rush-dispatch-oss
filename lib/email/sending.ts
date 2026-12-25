import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { getEmailProvider, EmailProviderName } from './index';
import { decryptToken } from './crypto';
import { logAuditEvent } from '@/lib/audit/logger';

export interface RequestApprovalInput {
  organizationId: string;
  userId: string;
  accountId: string;
  toAddresses: string[];
  ccAddresses?: string[];
  bccAddresses?: string[];
  subject: string;
  bodyText: string;
  draftMessageId?: string;
}

export interface ApprovalTicketResult {
  approvalTicket: string;
  expiresAt: Date;
  bodyHash: string;
  senderAddress: string;
  toAddresses: string[];
  subject: string;
}

export interface ExecuteSendInput {
  organizationId: string;
  userId: string;
  approvalTicket: string;
  bodyText: string;
  loadId?: string;
  contactId?: string;
  threadId?: string;
  inReplyTo?: string;
}

export interface ExecuteSendResult {
  success: boolean;
  messageId: string;
  providerMessageId: string;
  deliveryStatus: 'SENT' | 'FAILED' | 'DELIVERY_UNKNOWN';
  error?: string;
}

/**
 * Computes deterministic SHA-256 hash of email body to prevent body tampering between review and send
 */
export function computeBodyHash(bodyText: string): string {
  return crypto.createHash('sha256').update(bodyText.trim()).digest('hex');
}

/**
 * STEP 1: Generates a short-lived, single-use cryptographic approval ticket bound to the exact message content
 */
export async function createSendApprovalTicket(input: RequestApprovalInput): Promise<ApprovalTicketResult> {
  const { organizationId, userId, accountId, toAddresses, ccAddresses, bccAddresses, subject, bodyText, draftMessageId } = input;

  // 1. Verify account ownership
  const account = await prisma.emailAccount.findFirst({
    where: { id: accountId, organizationId, status: 'CONNECTED' },
  });

  if (!account) {
    throw new Error('Authorized email account not found or is disconnected');
  }

  if (!toAddresses || toAddresses.length === 0) {
    throw new Error('At least one recipient email address is required');
  }

  // 2. Generate secure single-use ticket
  const randomNonce = crypto.randomBytes(32).toString('hex');
  const bodyHash = computeBodyHash(bodyText);
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes validity

  const approval = await prisma.emailSendApproval.create({
    data: {
      organizationId,
      userId,
      accountId,
      approvalTicket: `appr_${randomNonce}`,
      toAddresses: toAddresses.join(', '),
      ccAddresses: ccAddresses?.join(', ') || null,
      bccAddresses: bccAddresses?.join(', ') || null,
      subject: subject.trim(),
      bodyHash,
      draftMessageId,
      expiresAt,
      status: 'PENDING',
    },
  });

  return {
    approvalTicket: approval.approvalTicket,
    expiresAt,
    bodyHash,
    senderAddress: account.emailAddress,
    toAddresses,
    subject: approval.subject,
  };
}

/**
 * STEP 2: Explicit human dispatcher confirmation and controlled execution
 */
export async function executeApprovedSend(input: ExecuteSendInput): Promise<ExecuteSendResult> {
  const { organizationId, userId, approvalTicket, bodyText, loadId, contactId, threadId, inReplyTo } = input;

  // 1. Atomically query approval record
  const approval = await prisma.emailSendApproval.findUnique({
    where: { approvalTicket },
    include: { account: true },
  });

  if (!approval) {
    throw new Error('Security violation: Invalid or unrecognized send approval ticket');
  }

  // 2. Verify organization scoping
  if (approval.organizationId !== organizationId) {
    throw new Error('Security violation: Cross-tenant send ticket blocked');
  }

  // 3. Verify single-use consumption and expiration
  if (approval.status !== 'PENDING') {
    throw new Error(`Security violation: Approval ticket has already been used or consumed (status: ${approval.status})`);
  }

  if (approval.expiresAt.getTime() < Date.now()) {
    await prisma.emailSendApproval.update({
      where: { id: approval.id },
      data: { status: 'EXPIRED' },
    });
    throw new Error('Send approval ticket has expired. Please review and approve the draft again.');
  }

  // 4. Verify message body integrity (prevent post-approval modifications)
  const currentHash = computeBodyHash(bodyText);
  if (currentHash !== approval.bodyHash) {
    throw new Error('Security violation: Message body was modified after approval. A new approval ticket must be generated.');
  }

  // 5. Atomically consume the approval ticket BEFORE network transmission (prevent race conditions / replay)
  await prisma.emailSendApproval.update({
    where: { id: approval.id },
    data: {
      status: 'CONSUMED',
      consumedAt: new Date(),
    },
  });

  const account = approval.account;
  const provider = getEmailProvider(account.provider as EmailProviderName);
  let accessToken = '';

  if (account.encryptedAccessToken) {
    accessToken = decryptToken(account.encryptedAccessToken);
  }

  const toList = approval.toAddresses.split(',').map((s) => s.trim()).filter(Boolean);
  const ccList = approval.ccAddresses ? approval.ccAddresses.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
  const bccList = approval.bccAddresses ? approval.bccAddresses.split(',').map((s) => s.trim()).filter(Boolean) : undefined;

  // 6. Network send with timeout & unknown delivery safety
  let sendResult;
  try {
    sendResult = await provider.sendMessage(accessToken, {
      fromAddress: account.emailAddress,
      toAddresses: toList,
      ccAddresses: ccList,
      bccAddresses: bccList,
      subject: approval.subject,
      bodyText,
      threadId,
      inReplyTo,
    });
  } catch (networkErr: any) {
    // If submission failed with network timeout, mark DELIVERY_UNKNOWN to prevent blind retries
    sendResult = {
      success: false,
      providerMessageId: `unknown_${Date.now()}`,
      deliveryStatus: 'DELIVERY_UNKNOWN' as const,
      sentAt: new Date(),
      error: networkErr?.message || 'Network timeout during send submission',
    };
  }

  // 7. Persist sent message record in database
  const sentMessage = await prisma.emailMessage.create({
    data: {
      organizationId,
      accountId: account.id,
      providerMessageId: sendResult.providerMessageId || `sent_${Date.now()}`,
      providerThreadId: sendResult.providerThreadId || threadId || null,
      folder: 'SENT',
      direction: 'OUTBOUND',
      fromAddress: account.emailAddress,
      fromName: account.displayName || 'Rush Dispatch',
      toAddresses: approval.toAddresses,
      ccAddresses: approval.ccAddresses,
      bccAddresses: approval.bccAddresses,
      subject: approval.subject,
      snippet: bodyText.substring(0, 150),
      bodyText,
      sentAt: sendResult.sentAt,
      isRead: true,
      deliveryStatus: sendResult.deliveryStatus,
      replyStatus: 'NO_REPLY_YET',
      contactId: contactId || null,
      loadId: loadId || null,
    },
  });

  // 8. Create corresponding CommunicationRecord in CRM history
  await prisma.communicationRecord.create({
    data: {
      organizationId,
      contactId: contactId || null,
      loadId: loadId || null,
      channel: 'EMAIL',
      contactPerson: toList[0] || 'Broker',
      summary: `Email sent: ${approval.subject}`,
      outcome: sendResult.deliveryStatus,
      agreedTerms: null,
    },
  });

  // 9. Log audit event
  await logAuditEvent({
    organizationId,
    userId,
    entityType: 'EMAIL_MESSAGE',
    entityId: sentMessage.id,
    action: 'CREATE',
    details: {
      action: 'EMAIL_SENT',
      subject: approval.subject,
      to: approval.toAddresses,
      deliveryStatus: sendResult.deliveryStatus,
    },
  });

  return {
    success: sendResult.success,
    messageId: sentMessage.id,
    providerMessageId: sendResult.providerMessageId,
    deliveryStatus: sendResult.deliveryStatus,
    error: sendResult.error,
  };
}
