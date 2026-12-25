export type EmailProviderName = 'GMAIL' | 'OUTLOOK' | 'MOCK';

export interface TokenResponse {
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds: number;
  tokenType: string;
  scope?: string;
  emailAddress?: string;
  displayName?: string;
}

export interface SyncOptions {
  maxResults?: number;
  syncCursor?: string;
  folder?: 'INBOX' | 'SENT' | 'DRAFTS';
  query?: string;
}

export interface SyncMessagePayload {
  providerMessageId: string;
  providerThreadId?: string;
  folder: 'INBOX' | 'SENT' | 'DRAFTS';
  direction: 'INBOUND' | 'OUTBOUND';
  fromAddress: string;
  fromName?: string;
  toAddresses: string[];
  ccAddresses?: string[];
  bccAddresses?: string[];
  subject: string;
  snippet?: string;
  bodyText: string;
  bodyHtml?: string;
  receivedAt?: Date;
  sentAt?: Date;
  isRead: boolean;
}

export interface SyncResult {
  messages: SyncMessagePayload[];
  nextSyncCursor?: string;
  hasMore: boolean;
  syncTimestamp: Date;
}

export interface SendMessageOptions {
  fromAddress: string;
  toAddresses: string[];
  ccAddresses?: string[];
  bccAddresses?: string[];
  subject: string;
  bodyText: string;
  bodyHtml?: string;
  threadId?: string;
  inReplyTo?: string;
}

export interface SendResult {
  success: boolean;
  providerMessageId: string;
  providerThreadId?: string;
  deliveryStatus: 'SENT' | 'FAILED' | 'DELIVERY_UNKNOWN';
  sentAt: Date;
  error?: string;
}

export interface EmailProvider {
  readonly name: EmailProviderName;
  getAuthUrl(options: { state: string; codeChallenge?: string; redirectUri: string }): Promise<string>;
  exchangeCode(options: { code: string; codeVerifier?: string; redirectUri: string }): Promise<TokenResponse>;
  refreshToken(refreshToken: string): Promise<TokenResponse>;
  fetchMessages(accessToken: string, options?: SyncOptions): Promise<SyncResult>;
  sendMessage(accessToken: string, options: SendMessageOptions): Promise<SendResult>;
  revokeToken(token: string): Promise<boolean>;
}
