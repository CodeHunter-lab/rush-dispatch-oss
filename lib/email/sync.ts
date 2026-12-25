import { prisma } from '@/lib/prisma';
import { getEmailProvider, EmailProviderName } from './index';
import { decryptToken, encryptToken } from './crypto';
import { sanitizeEmailHtml, sanitizeEmailText } from './sanitization';
import { matchBrokerContact, matchLoad } from './association';

export interface SyncSummary {
  success: boolean;
  accountId: string;
  totalFetched: number;
  newSynced: number;
  duplicatesSkipped: number;
  lastSyncAt: Date;
  error?: string;
}

/**
 * Deterministically analyzes message snippet/subject for human review suggestions (NOT autonomous decisions)
 */
function deriveSentimentSuggestion(subject: string, text: string): string {
  const combined = `${subject} ${text}`.toLowerCase();
  if (combined.includes('rate con') || combined.includes('approved') || combined.includes('booked')) {
    return 'ACCEPTED';
  }
  if (combined.includes('counter') || combined.includes('can you do') || combined.includes('best rate')) {
    return 'NEGOTIATING';
  }
  if (combined.includes('no longer available') || combined.includes('covered') || combined.includes('passed')) {
    return 'DECLINED';
  }
  if (combined.includes('detention') || combined.includes('delay') || combined.includes('urgent')) {
    return 'NEEDS_REVIEW';
  }
  return 'INTERESTED';
}

/**
 * Bounded synchronization runner for an authorized organization email account
 */
export async function syncEmailAccount(options: {
  accountId: string;
  organizationId: string;
  limit?: number;
  folder?: 'INBOX' | 'SENT' | 'DRAFTS';
}): Promise<SyncSummary> {
  const { accountId, organizationId, limit = 20, folder = 'INBOX' } = options;

  // 1. Fetch authorized account
  const account = await prisma.emailAccount.findFirst({
    where: { id: accountId, organizationId },
  });

  if (!account) {
    return {
      success: false,
      accountId,
      totalFetched: 0,
      newSynced: 0,
      duplicatesSkipped: 0,
      lastSyncAt: new Date(),
      error: 'Email account not found or access denied',
    };
  }

  if (account.status === 'DISCONNECTED') {
    return {
      success: false,
      accountId,
      totalFetched: 0,
      newSynced: 0,
      duplicatesSkipped: 0,
      lastSyncAt: account.lastSyncAt || new Date(),
      error: 'Email account is currently disconnected. Please reconnect via OAuth settings.',
    };
  }

  const provider = getEmailProvider(account.provider as EmailProviderName);
  let accessToken = '';

  // 2. Resolve and refresh credentials if applicable
  if (account.encryptedAccessToken) {
    try {
      accessToken = decryptToken(account.encryptedAccessToken);

      // Check token expiration
      if (account.tokenExpiresAt && account.tokenExpiresAt.getTime() < Date.now() + 60000) {
        if (account.encryptedRefreshToken) {
          const refreshToken = decryptToken(account.encryptedRefreshToken);
          const refreshResult = await provider.refreshToken(refreshToken);
          accessToken = refreshResult.accessToken;

          await prisma.emailAccount.update({
            where: { id: account.id },
            data: {
              encryptedAccessToken: encryptToken(refreshResult.accessToken),
              tokenExpiresAt: new Date(Date.now() + refreshResult.expiresInSeconds * 1000),
            },
          });
        }
      }
    } catch (tokenErr) {
      return {
        success: false,
        accountId,
        totalFetched: 0,
        newSynced: 0,
        duplicatesSkipped: 0,
        lastSyncAt: new Date(),
        error: 'Failed to decrypt or refresh provider access token',
      };
    }
  }

  try {
    // 3. Bounded fetch from provider
    const fetchResult = await provider.fetchMessages(accessToken, {
      maxResults: Math.min(limit, 50),
      folder,
      syncCursor: account.syncCursor || undefined,
    });

    let newSynced = 0;
    let duplicatesSkipped = 0;

    // 4. Ingest and persist messages with deterministic association
    for (const msg of fetchResult.messages) {
      const existing = await prisma.emailMessage.findUnique({
        where: {
          accountId_providerMessageId: {
            accountId: account.id,
            providerMessageId: msg.providerMessageId,
          },
        },
      });

      if (existing) {
        duplicatesSkipped++;
        // Keep read status synced without mutating content
        if (existing.isRead !== msg.isRead) {
          await prisma.emailMessage.update({
            where: { id: existing.id },
            data: { isRead: msg.isRead },
          });
        }
        continue;
      }

      // Sanitize untrusted content
      const cleanSubject = msg.subject ? msg.subject.trim() : '(No Subject)';
      const cleanText = sanitizeEmailText(msg.bodyText);
      const cleanHtml = msg.bodyHtml ? sanitizeEmailHtml(msg.bodyHtml) : null;

      // Deterministic contact and load matching
      const contactMatch = await matchBrokerContact({
        organizationId,
        fromAddress: msg.fromAddress,
        toAddresses: msg.toAddresses,
      });

      const loadMatch = await matchLoad({
        organizationId,
        subject: cleanSubject,
        bodyText: cleanText,
      });

      const aiSentiment = deriveSentimentSuggestion(cleanSubject, cleanText);

      await prisma.emailMessage.create({
        data: {
          organizationId,
          accountId: account.id,
          providerMessageId: msg.providerMessageId,
          providerThreadId: msg.providerThreadId,
          folder: msg.folder,
          direction: msg.direction,
          fromAddress: msg.fromAddress,
          fromName: msg.fromName,
          toAddresses: msg.toAddresses.join(', '),
          ccAddresses: msg.ccAddresses?.join(', ') || null,
          bccAddresses: msg.bccAddresses?.join(', ') || null,
          subject: cleanSubject,
          snippet: msg.snippet || cleanText.substring(0, 150),
          bodyText: cleanText,
          bodyHtml: cleanHtml,
          receivedAt: msg.receivedAt || new Date(),
          sentAt: msg.sentAt,
          isRead: msg.isRead,
          deliveryStatus: 'DELIVERED',
          replyStatus: 'NO_REPLY_YET',
          aiSentiment,
          contactId: contactMatch.contactId,
          loadId: loadMatch.loadId,
        },
      });

      newSynced++;
    }

    // 5. Update sync timestamp and cursor
    const now = new Date();
    await prisma.emailAccount.update({
      where: { id: account.id },
      data: {
        lastSyncAt: now,
        syncCursor: fetchResult.nextSyncCursor || null,
        errorMessage: null,
      },
    });

    return {
      success: true,
      accountId: account.id,
      totalFetched: fetchResult.messages.length,
      newSynced,
      duplicatesSkipped,
      lastSyncAt: now,
    };
  } catch (syncErr: any) {
    await prisma.emailAccount.update({
      where: { id: account.id },
      data: {
        errorMessage: `Sync error: ${syncErr?.message || 'Provider communication failed'}`,
      },
    });

    return {
      success: false,
      accountId: account.id,
      totalFetched: 0,
      newSynced: 0,
      duplicatesSkipped: 0,
      lastSyncAt: new Date(),
      error: syncErr?.message || 'Failed to sync with email provider',
    };
  }
}
