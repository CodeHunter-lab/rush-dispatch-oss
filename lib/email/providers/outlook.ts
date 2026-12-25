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

export class OutlookProvider implements EmailProvider {
  readonly name: EmailProviderName = 'OUTLOOK';

  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly tenantId: string;

  constructor() {
    this.clientId = process.env.MICROSOFT_CLIENT_ID || '';
    this.clientSecret = process.env.MICROSOFT_CLIENT_SECRET || '';
    this.tenantId = process.env.MICROSOFT_TENANT_ID || 'common';
  }

  isConfigured(): boolean {
    return Boolean(this.clientId && this.clientSecret);
  }

  async getAuthUrl(options: { state: string; codeChallenge?: string; redirectUri: string }): Promise<string> {
    if (!this.isConfigured()) {
      throw new Error(
        'Microsoft Graph OAuth is not configured. MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET must be set in server environment.'
      );
    }

    const params = new URLSearchParams({
      client_id: this.clientId,
      response_type: 'code',
      redirect_uri: options.redirectUri,
      response_mode: 'query',
      scope: 'offline_access Mail.Read Mail.Send User.Read',
      state: options.state,
    });

    if (options.codeChallenge) {
      params.append('code_challenge', options.codeChallenge);
      params.append('code_challenge_method', 'S256');
    }

    return `https://login.microsoftonline.com/${this.tenantId}/oauth2/v2.0/authorize?${params.toString()}`;
  }

  async exchangeCode(options: { code: string; codeVerifier?: string; redirectUri: string }): Promise<TokenResponse> {
    if (!this.isConfigured()) {
      throw new Error('Microsoft Graph credentials are not configured');
    }

    const bodyParams = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      code: options.code,
      redirect_uri: options.redirectUri,
      grant_type: 'authorization_code',
    });

    if (options.codeVerifier) {
      bodyParams.append('code_verifier', options.codeVerifier);
    }

    const res = await fetch(`https://login.microsoftonline.com/${this.tenantId}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: bodyParams.toString(),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(`Microsoft token exchange failed: ${err.error_description || res.statusText}`);
    }

    const data = await res.json();
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresInSeconds: data.expires_in || 3600,
      tokenType: data.token_type || 'Bearer',
      scope: data.scope,
    };
  }

  async refreshToken(refreshToken: string): Promise<TokenResponse> {
    if (!this.isConfigured()) {
      throw new Error('Microsoft credentials are not configured');
    }

    const bodyParams = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });

    const res = await fetch(`https://login.microsoftonline.com/${this.tenantId}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: bodyParams.toString(),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(`Microsoft token refresh failed: ${err.error_description || res.statusText}`);
    }

    const data = await res.json();
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || refreshToken,
      expiresInSeconds: data.expires_in || 3600,
      tokenType: data.token_type || 'Bearer',
      scope: data.scope,
    };
  }

  async fetchMessages(accessToken: string, options?: SyncOptions): Promise<SyncResult> {
    if (!this.isConfigured()) {
      throw new Error('Microsoft Graph credentials not configured');
    }

    const limit = options?.maxResults || 20;
    const url = `https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$top=${limit}&$select=id,conversationId,from,toRecipients,subject,bodyPreview,body,receivedDateTime,isRead`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!res.ok) {
      throw new Error(`Failed to fetch Outlook messages: ${res.statusText}`);
    }

    const data = await res.json();
    const rawList = data.value || [];
    const messages: SyncMessagePayload[] = rawList.map((item: any) => ({
      providerMessageId: item.id,
      providerThreadId: item.conversationId,
      folder: 'INBOX' as const,
      direction: 'INBOUND' as const,
      fromAddress: item.from?.emailAddress?.address || '',
      fromName: item.from?.emailAddress?.name,
      toAddresses: (item.toRecipients || []).map((r: any) => r.emailAddress?.address).filter(Boolean),
      subject: item.subject || '',
      snippet: item.bodyPreview || '',
      bodyText: item.bodyPreview || '',
      bodyHtml: item.body?.content,
      receivedAt: item.receivedDateTime ? new Date(item.receivedDateTime) : new Date(),
      isRead: Boolean(item.isRead),
    }));

    return {
      messages,
      nextSyncCursor: data['@odata.nextLink'],
      hasMore: Boolean(data['@odata.nextLink']),
      syncTimestamp: new Date(),
    };
  }

  async sendMessage(accessToken: string, options: SendMessageOptions): Promise<SendResult> {
    if (!this.isConfigured()) {
      throw new Error('Microsoft credentials not configured');
    }

    const messagePayload = {
      message: {
        subject: options.subject,
        body: {
          contentType: 'Text',
          content: options.bodyText,
        },
        toRecipients: options.toAddresses.map((addr) => ({
          emailAddress: { address: addr },
        })),
        ccRecipients: options.ccAddresses?.map((addr) => ({
          emailAddress: { address: addr },
        })),
      },
      saveToSentItems: 'true',
    };

    const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messagePayload),
    });

    if (!res.ok) {
      return {
        success: false,
        providerMessageId: '',
        deliveryStatus: 'FAILED',
        sentAt: new Date(),
        error: `Outlook sendMail API error: ${res.statusText}`,
      };
    }

    return {
      success: true,
      providerMessageId: `ms_${Date.now()}`,
      providerThreadId: options.threadId,
      deliveryStatus: 'SENT',
      sentAt: new Date(),
    };
  }

  async revokeToken(token: string): Promise<boolean> {
    return true;
  }
}
