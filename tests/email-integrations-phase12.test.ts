import { describe, it, expect, beforeEach } from 'vitest';
import { GmailProvider } from '../lib/email/providers/gmail';
import { OutlookProvider } from '../lib/email/providers/outlook';
import { MockEmailProvider } from '../lib/email/providers/mock';
import { computeBodyHash } from '../lib/email/sending';
import { extractCleanEmail } from '../lib/email/association';
import { generatePkce, createOAuthState, validateOAuthCallbackState } from '../lib/email/oauth';
import { encryptToken, decryptToken } from '../lib/email/crypto';

describe('Phase 12.3, 12.4, 12.5 — Email & Broker Communications Architecture Tests', () => {
  describe('PKCE and OAuth State Security', () => {
    it('should generate valid RFC 7636 PKCE challenges', () => {
      const pkce = generatePkce();
      expect(pkce.codeVerifier).toBeDefined();
      expect(pkce.codeChallenge).toBeDefined();
      expect(pkce.codeChallengeMethod).toBe('S256');
      expect(pkce.codeVerifier.length).toBeGreaterThanOrEqual(43);
      expect(pkce.codeChallenge.length).toBeGreaterThanOrEqual(43);
    });

    it('should generate and validate tamper-resistant signed OAuth states', () => {
      const state = createOAuthState({
        organizationId: 'org_test_123',
        userId: 'usr_test_456',
        provider: 'GMAIL',
        redirectUri: 'http://localhost:3000/api/email/callback',
      });

      expect(typeof state).toBe('string');
      expect(state.includes('.')).toBe(true);

      const validated = validateOAuthCallbackState(state);
      expect(validated.organizationId).toBe('org_test_123');
      expect(validated.userId).toBe('usr_test_456');
      expect(validated.provider).toBe('GMAIL');
    });

    it('should reject tampered or forged OAuth states', () => {
      const state = createOAuthState({
        organizationId: 'org_test_123',
        userId: 'usr_test_456',
        provider: 'OUTLOOK',
        redirectUri: 'http://localhost:3000/api/email/callback',
      });

      const [payload, sig] = state.split('.');
      const tampered = `${payload}.forged_signature_hex`;

      expect(() => validateOAuthCallbackState(tampered)).toThrow();
    });

    it('should reject redirect URIs not in whitelist', () => {
      expect(() =>
        createOAuthState({
          organizationId: 'org_1',
          userId: 'usr_1',
          provider: 'GMAIL',
          redirectUri: 'https://evil-hacker.com/steal-token',
        })
      ).toThrow(/untrusted redirect URI/i);
    });
  });

  describe('Token AES-256-GCM Encryption', () => {
    it('should encrypt and decrypt tokens safely', () => {
      const rawToken = 'ya29.a0AfH6SMD_mock_google_oauth_access_token_super_secret';
      const encrypted = encryptToken(rawToken);

      expect(encrypted).not.toBe(rawToken);
      expect(encrypted.split(':').length).toBe(3); // iv:ciphertext:authTag

      const decrypted = decryptToken(encrypted);
      expect(decrypted).toBe(rawToken);
    });

    it('should fail decryption if auth tag is tampered', () => {
      const rawToken = 'secret-token';
      const encrypted = encryptToken(rawToken);
      const parts = encrypted.split(':');
      // Tamper ciphertext
      parts[1] = parts[1].slice(0, -2) + 'aa';
      const tampered = parts.join(':');

      expect(() => decryptToken(tampered)).toThrow();
    });
  });

  describe('Gmail Provider Contract', () => {
    it('should require credentials when unconfigured', async () => {
      const originalClientId = process.env.GMAIL_CLIENT_ID;
      const originalSecret = process.env.GMAIL_CLIENT_SECRET;
      delete process.env.GMAIL_CLIENT_ID;
      delete process.env.GMAIL_CLIENT_SECRET;

      const provider = new GmailProvider();
      expect(provider.isConfigured()).toBe(false);

      await expect(
        provider.getAuthUrl({
          state: 'state123',
          redirectUri: 'http://localhost:3000/callback',
        })
      ).rejects.toThrow(/not configured/i);

      process.env.GMAIL_CLIENT_ID = originalClientId;
      process.env.GMAIL_CLIENT_SECRET = originalSecret;
    });

    it('should format valid Gmail OAuth authorization URLs with PKCE', async () => {
      process.env.GMAIL_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
      process.env.GMAIL_CLIENT_SECRET = 'test-client-secret';

      const provider = new GmailProvider();
      expect(provider.isConfigured()).toBe(true);

      const url = await provider.getAuthUrl({
        state: 'secure_state_val',
        codeChallenge: 'pkce_challenge_val',
        redirectUri: 'http://localhost:3000/api/email/callback',
      });

      expect(url).toContain('https://accounts.google.com/o/oauth2/v2/auth');
      expect(url).toContain('client_id=test-client-id');
      expect(url).toContain('code_challenge=pkce_challenge_val');
      expect(url).toContain('code_challenge_method=S256');
      expect(url).toContain('gmail.readonly');
      expect(url).toContain('gmail.send');
    });
  });

  describe('Microsoft Outlook Provider Contract', () => {
    it('should require credentials when unconfigured', async () => {
      const originalClientId = process.env.MICROSOFT_CLIENT_ID;
      const originalSecret = process.env.MICROSOFT_CLIENT_SECRET;
      delete process.env.MICROSOFT_CLIENT_ID;
      delete process.env.MICROSOFT_CLIENT_SECRET;

      const provider = new OutlookProvider();
      expect(provider.isConfigured()).toBe(false);

      await expect(
        provider.getAuthUrl({
          state: 'state123',
          redirectUri: 'http://localhost:3000/callback',
        })
      ).rejects.toThrow(/not configured/i);

      process.env.MICROSOFT_CLIENT_ID = originalClientId;
      process.env.MICROSOFT_CLIENT_SECRET = originalSecret;
    });

    it('should format valid Microsoft Graph authorization URLs with PKCE and scopes', async () => {
      process.env.MICROSOFT_CLIENT_ID = 'test-ms-client-id';
      process.env.MICROSOFT_CLIENT_SECRET = 'test-ms-secret';

      const provider = new OutlookProvider();
      expect(provider.isConfigured()).toBe(true);

      const url = await provider.getAuthUrl({
        state: 'secure_ms_state',
        codeChallenge: 'ms_code_challenge',
        redirectUri: 'http://localhost:3000/api/email/callback',
      });

      expect(url).toContain('https://login.microsoftonline.com/common/oauth2/v2.0/authorize');
      expect(url).toContain('client_id=test-ms-client-id');
      expect(url).toContain('code_challenge=ms_code_challenge');
      expect(url).toContain('code_challenge_method=S256');
      expect(url).toContain('Mail.Read');
      expect(url).toContain('Mail.Send');
    });
  });

  describe('Mock Email Provider for Offline Sandbox Verification', () => {
    it('should simulate inbox synchronization with authentic freight broker messages', async () => {
      const mockProvider = new MockEmailProvider();
      const sync = await mockProvider.fetchMessages('mock_token');

      expect(sync.messages.length).toBeGreaterThanOrEqual(3);
      const chRobinsonMsg = sync.messages.find((m) => m.fromAddress.includes('ch.com') || m.subject.includes('CHR'));
      expect(chRobinsonMsg).toBeDefined();
      expect(chRobinsonMsg?.subject).toContain('RATE CON');
    });

    it('should simulate sending an approved email message', async () => {
      const mockProvider = new MockEmailProvider();
      const sendResult = await mockProvider.sendMessage('mock_token', {
        fromAddress: 'dispatch@rushdispatch.com',
        toAddresses: ['broker@coyote.com'],
        subject: 'Rate Confirmation Signed - Load #COY-402910',
        bodyText: 'Driver details: John Doe, Tractor #101, Trailer #5301. ETA 08:00.',
      });

      expect(sendResult.success).toBe(true);
      expect(sendResult.deliveryStatus).toBe('SENT');
      expect(sendResult.providerMessageId).toBeDefined();
    });
  });

  describe('Email Two-Step Cryptographic Integrity', () => {
    it('should compute deterministic SHA-256 hash of message body', () => {
      const body1 = 'Please confirm pickup time is 08:00 AM CT.';
      const body2 = 'Please confirm pickup time is 08:00 AM CT.';
      const tampered = 'Please confirm pickup time is 09:00 AM CT.';

      const hash1 = computeBodyHash(body1);
      const hash2 = computeBodyHash(body2);
      const hashTampered = computeBodyHash(tampered);

      expect(hash1).toBe(hash2);
      expect(hash1).not.toBe(hashTampered);
      expect(hash1.length).toBe(64); // 256-bit hex
    });

    it('should extract clean email addresses from diverse header formats', () => {
      expect(extractCleanEmail('Sarah Jenkins <sarah@chrobinson.com>')).toBe('sarah@chrobinson.com');
      expect(extractCleanEmail('dispatch@tql.com')).toBe('dispatch@tql.com');
      expect(extractCleanEmail('  "Carrier Ops" <ops@coyote.com> ')).toBe('ops@coyote.com');
      expect(extractCleanEmail('')).toBe('');
    });
  });
});
