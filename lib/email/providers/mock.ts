import {
  EmailProvider,
  EmailProviderName,
  TokenResponse,
  SyncOptions,
  SyncResult,
  SendMessageOptions,
  SendResult,
  SyncMessagePayload,
} from '../types';

export class MockEmailProvider implements EmailProvider {
  readonly name: EmailProviderName = 'MOCK';

  private mockInbox: SyncMessagePayload[] = [
    {
      providerMessageId: 'mock_msg_001',
      providerThreadId: 'mock_thread_chr',
      folder: 'INBOX',
      direction: 'INBOUND',
      fromAddress: 'broker.rep@freight-ch.com',
      fromName: 'Sarah Jenkins (C.H. Robinson)',
      toAddresses: ['dispatch@rushdispatch.com'],
      subject: 'RATE CON - LOAD #CHR-884920 - Chicago IL to Atlanta GA',
      snippet: 'Please find attached the signed rate confirmation for load CHR-884920 at $2,850. Confirm driver info ASAP.',
      bodyText: 'Hi Dispatch,\n\nPlease find attached the signed rate confirmation for load CHR-884920.\nRate: $2,850 all-in.\nPickup: Chicago, IL tomorrow 08:00 CT.\nDelivery: Atlanta, GA next day 14:00 ET.\n\nPlease reply with driver name, cell, and tractor/trailer unit numbers.\n\nThanks,\nSarah Jenkins\nC.H. Robinson Worldwide',
      bodyHtml: '<p>Hi Dispatch,</p><p>Please find attached the signed rate confirmation for load <strong>CHR-884920</strong>.</p><p>Rate: $2,850 all-in.<br/>Pickup: Chicago, IL tomorrow 08:00 CT.<br/>Delivery: Atlanta, GA next day 14:00 ET.</p><p>Please reply with driver name, cell, and tractor/trailer unit numbers.</p><p>Thanks,<br/>Sarah Jenkins<br/>C.H. Robinson Worldwide</p>',
      receivedAt: new Date(Date.now() - 3600 * 1000 * 4), // 4 hours ago
      isRead: false,
    },
    {
      providerMessageId: 'mock_msg_002',
      providerThreadId: 'mock_thread_tql',
      folder: 'INBOX',
      direction: 'INBOUND',
      fromAddress: 'rates@tql-brokerage.com',
      fromName: 'Marcus Vance (TQL)',
      toAddresses: ['dispatch@rushdispatch.com'],
      subject: 'Counteroffer: Load #TQL-992144 Dallas TX to Memphis TN',
      snippet: 'We can come up to $1,950 on this flatbed run. Let me know if that works so we can lock it in.',
      bodyText: 'Hey Team,\n\nReceived your counteroffer on load TQL-992144. Max we can do on this run is $1,950 ($3.25/mile). 46,000 lbs steel coils, tarps required.\n\nCan you take it at $1,950?\n\nMarcus Vance\nTotal Quality Logistics',
      receivedAt: new Date(Date.now() - 3600 * 1000 * 2), // 2 hours ago
      isRead: true,
    },
    {
      providerMessageId: 'mock_msg_003',
      providerThreadId: 'mock_thread_coyote',
      folder: 'INBOX',
      direction: 'INBOUND',
      fromAddress: 'ops@coyote-logistics.com',
      fromName: 'Coyote Carrier Operations',
      toAddresses: ['dispatch@rushdispatch.com'],
      subject: 'Detention Approved - Ref #COY-402910 - 2.5 Hours ($125.00)',
      snippet: 'Detention claim verified via dock in/out times. An amended rate confirmation will be sent shortly.',
      bodyText: 'Carrier Support,\n\nWe have reviewed driver check-in times for load COY-402910 at receiver facility.\nDetention of 2.5 hours has been approved at $50/hour ($125 total).\nAn updated rate con will be emailed shortly.\n\nCoyote Logistics Operations',
      receivedAt: new Date(Date.now() - 3600 * 1000 * 24), // 1 day ago
      isRead: true,
    },
  ];

  private mockSentBox: SyncMessagePayload[] = [];

  async getAuthUrl(options: { state: string; codeChallenge?: string; redirectUri: string }): Promise<string> {
    const params = new URLSearchParams({
      state: options.state,
      redirect_uri: options.redirectUri,
      mock_auth: 'true',
    });
    return `${options.redirectUri}?code=mock_oauth_code_success&${params.toString()}`;
  }

  async exchangeCode(options: { code: string; codeVerifier?: string; redirectUri: string }): Promise<TokenResponse> {
    if (!options.code || options.code.includes('fail')) {
      throw new Error('Mock OAuth code exchange failed');
    }

    return {
      accessToken: `mock_access_token_${Date.now()}`,
      refreshToken: `mock_refresh_token_${Date.now()}`,
      expiresInSeconds: 3600,
      tokenType: 'Bearer',
      scope: 'https://mail.mock.rushdispatch.com/read https://mail.mock.rushdispatch.com/send',
      emailAddress: 'mock.dispatcher@rushdispatch.com',
      displayName: 'Rush Dispatch Mock User',
    };
  }

  async refreshToken(refreshToken: string): Promise<TokenResponse> {
    if (!refreshToken || refreshToken.includes('invalid')) {
      throw new Error('Mock refresh token invalid or revoked');
    }

    return {
      accessToken: `mock_refreshed_access_${Date.now()}`,
      refreshToken: `mock_refreshed_token_${Date.now()}`,
      expiresInSeconds: 3600,
      tokenType: 'Bearer',
      scope: 'mock_scope',
    };
  }

  async fetchMessages(accessToken: string, options?: SyncOptions): Promise<SyncResult> {
    const folder = options?.folder || 'INBOX';
    const source = folder === 'SENT' ? this.mockSentBox : this.mockInbox;
    const limit = options?.maxResults || 20;

    let filtered = [...source];
    if (options?.query) {
      const q = options.query.toLowerCase();
      filtered = filtered.filter(
        (m) =>
          m.subject.toLowerCase().includes(q) ||
          m.fromAddress.toLowerCase().includes(q) ||
          m.bodyText.toLowerCase().includes(q)
      );
    }

    const messages = filtered.slice(0, limit);

    return {
      messages,
      nextSyncCursor: messages.length >= limit ? 'mock_cursor_page_2' : undefined,
      hasMore: filtered.length > limit,
      syncTimestamp: new Date(),
    };
  }

  async sendMessage(accessToken: string, options: SendMessageOptions): Promise<SendResult> {
    const providerMessageId = `mock_sent_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const providerThreadId = options.threadId || `mock_thread_${Date.now()}`;

    const sentMessage: SyncMessagePayload = {
      providerMessageId,
      providerThreadId,
      folder: 'SENT',
      direction: 'OUTBOUND',
      fromAddress: options.fromAddress,
      fromName: 'Rush Dispatch',
      toAddresses: options.toAddresses,
      ccAddresses: options.ccAddresses,
      bccAddresses: options.bccAddresses,
      subject: options.subject,
      snippet: options.bodyText.substring(0, 100),
      bodyText: options.bodyText,
      bodyHtml: options.bodyHtml,
      sentAt: new Date(),
      isRead: true,
    };

    this.mockSentBox.unshift(sentMessage);

    return {
      success: true,
      providerMessageId,
      providerThreadId,
      deliveryStatus: 'SENT',
      sentAt: new Date(),
    };
  }

  async revokeToken(token: string): Promise<boolean> {
    return true;
  }
}
