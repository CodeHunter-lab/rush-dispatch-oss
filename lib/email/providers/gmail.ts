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

export class GmailProvider implements EmailProvider {
  readonly name: EmailProviderName = 'GMAIL';

  private readonly clientId: string;
  private readonly clientSecret: string;

  constructor() {
    this.clientId = process.env.GMAIL_CLIENT_ID || '';
    this.clientSecret = process.env.GMAIL_CLIENT_SECRET || '';
  }

  isConfigured(): boolean {
    return Boolean(this.clientId && this.clientSecret);
  }

  async getAuthUrl(options: { state: string; codeChallenge?: string; redirectUri: string }): Promise<string> {
    if (!this.isConfigured()) {
      throw new Error(
        'Gmail OAuth is not configured. GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET must be set in server environment.'
      );
    }

    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: options.redirectUri,
      response_type: 'code',
      scope: [
        'https://www.googleapis.com/auth/gmail.readonly',
        'https://www.googleapis.com/auth/gmail.send',
        'https://www.googleapis.com/auth/userinfo.email',
      ].join(' '),
      access_type: 'offline',
      prompt: 'consent',
      state: options.state,
    });

    if (options.codeChallenge) {
      params.append('code_challenge', options.codeChallenge);
      params.append('code_challenge_method', 'S256');
    }

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async exchangeCode(options: { code: string; codeVerifier?: string; redirectUri: string }): Promise<TokenResponse> {
    if (!this.isConfigured()) {
      throw new Error('Gmail integration credentials are not configured');
    }

    const bodyParams = new URLSearchParams({
      code: options.code,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      redirect_uri: options.redirectUri,
      grant_type: 'authorization_code',
    });

    if (options.codeVerifier) {
      bodyParams.append('code_verifier', options.codeVerifier);
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: bodyParams.toString(),
    });

    if (!tokenRes.ok) {
      const err = await tokenRes.json().catch(() => ({}));
      throw new Error(`Gmail token exchange failed: ${err.error_description || tokenRes.statusText}`);
    }

    const data = await tokenRes.json();

    // Fetch user profile to get email address
    let emailAddress = '';
    let displayName = '';
    try {
      const profileRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
        headers: { Authorization: `Bearer ${data.access_token}` },
      });
      if (profileRes.ok) {
        const profile = await profileRes.json();
        emailAddress = profile.emailAddress || '';
      }
    } catch {
      // Profile fetch is non-critical
    }

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresInSeconds: data.expires_in || 3600,
      tokenType: data.token_type || 'Bearer',
      scope: data.scope,
      emailAddress,
      displayName,
    };
  }

  async refreshToken(refreshToken: string): Promise<TokenResponse> {
    if (!this.isConfigured()) {
      throw new Error('Gmail credentials are not configured');
    }

    const bodyParams = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: bodyParams.toString(),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(`Gmail token refresh failed: ${err.error_description || res.statusText}`);
    }

    const data = await res.json();
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || refreshToken, // Google sometimes omits new refresh token
      expiresInSeconds: data.expires_in || 3600,
      tokenType: data.token_type || 'Bearer',
      scope: data.scope,
    };
  }

  async fetchMessages(accessToken: string, options?: SyncOptions): Promise<SyncResult> {
    if (!this.isConfigured()) {
      throw new Error('Gmail credentials not configured');
    }

    const maxResults = options?.maxResults || 20;
    const q = options?.query || '';
    const params = new URLSearchParams({
      maxResults: String(maxResults),
      q,
    });
    if (options?.syncCursor) {
      params.append('pageToken', options.syncCursor);
    }

    const listRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!listRes.ok) {
      throw new Error(`Failed to list Gmail messages: ${listRes.statusText}`);
    }

    const listData = await listRes.json();
    const rawList = listData.messages || [];
    const messages: SyncMessagePayload[] = [];

    for (const item of rawList.slice(0, maxResults)) {
      try {
        const msgRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${item.id}?format=full`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (!msgRes.ok) continue;
        const msg = await msgRes.json();

        const headers = msg.payload?.headers || [];
        const getHeader = (name: string) =>
          headers.find((h: any) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

        const from = getHeader('From');
        const to = getHeader('To');
        const subject = getHeader('Subject');
        const dateStr = getHeader('Date');

        // Extract body
        let bodyText = msg.snippet || '';
        let bodyHtml = '';

        messages.push({
          providerMessageId: msg.id,
          providerThreadId: msg.threadId,
          folder: 'INBOX',
          direction: 'INBOUND',
          fromAddress: from,
          toAddresses: to ? [to] : [],
          subject,
          snippet: msg.snippet,
          bodyText,
          bodyHtml,
          receivedAt: dateStr ? new Date(dateStr) : new Date(Number(msg.internalDate)),
          isRead: !msg.labelIds?.includes('UNREAD'),
        });
      } catch {
        continue;
      }
    }

    return {
      messages,
      nextSyncCursor: listData.nextPageToken,
      hasMore: Boolean(listData.nextPageToken),
      syncTimestamp: new Date(),
    };
  }

  async sendMessage(accessToken: string, options: SendMessageOptions): Promise<SendResult> {
    if (!this.isConfigured()) {
      throw new Error('Gmail credentials not configured');
    }

    // Construct MIME RFC 2822 email format
    const lines = [
      `From: ${options.fromAddress}`,
      `To: ${options.toAddresses.join(', ')}`,
      options.ccAddresses?.length ? `Cc: ${options.ccAddresses.join(', ')}` : '',
      `Subject: ${options.subject}`,
      options.threadId ? `In-Reply-To: ${options.inReplyTo || options.threadId}` : '',
      options.threadId ? `References: ${options.inReplyTo || options.threadId}` : '',
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      '',
      options.bodyText,
    ].filter(Boolean);

    const rawMime = lines.join('\r\n');
    const base64UrlMessage = Buffer.from(rawMime, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const sendRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        raw: base64UrlMessage,
        threadId: options.threadId,
      }),
    });

    if (!sendRes.ok) {
      return {
        success: false,
        providerMessageId: '',
        deliveryStatus: 'FAILED',
        sentAt: new Date(),
        error: `Gmail send API error: ${sendRes.statusText}`,
      };
    }

    const data = await sendRes.json();
    return {
      success: true,
      providerMessageId: data.id,
      providerThreadId: data.threadId,
      deliveryStatus: 'SENT',
      sentAt: new Date(),
    };
  }

  async revokeToken(token: string): Promise<boolean> {
    try {
      const res = await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}
