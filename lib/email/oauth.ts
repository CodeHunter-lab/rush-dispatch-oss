import crypto from 'crypto';
import { signOAuthState, verifyOAuthState } from './crypto';
import { EmailProviderName } from './types';

export interface PkceChallenge {
  codeVerifier: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
}

/**
 * Generates RFC 7636 compliant PKCE code verifier and SHA-256 challenge
 */
export function generatePkce(): PkceChallenge {
  const verifierBytes = crypto.randomBytes(48);
  const codeVerifier = verifierBytes.toString('base64url');

  const hash = crypto.createHash('sha256').update(codeVerifier).digest();
  const codeChallenge = hash.toString('base64url');

  return {
    codeVerifier,
    codeChallenge,
    codeChallengeMethod: 'S256',
  };
}

/**
 * Validates that redirect URI belongs to an allowed safe domain
 */
export function validateRedirectUri(redirectUri: string, allowedOrigins?: string[]): boolean {
  try {
    const url = new URL(redirectUri);
    // In local dev, allow localhost
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
      return true;
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (appUrl) {
      const parsedApp = new URL(appUrl);
      if (url.origin === parsedApp.origin) {
        return true;
      }
    }

    if (allowedOrigins && allowedOrigins.includes(url.origin)) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Creates a signed, tamper-resistant OAuth state parameter binding organization and user
 */
export function createOAuthState(options: {
  organizationId: string;
  userId: string;
  provider: EmailProviderName;
  redirectUri: string;
  codeVerifier?: string;
}): string {
  if (!validateRedirectUri(options.redirectUri)) {
    throw new Error(`Security violation: Invalid or untrusted redirect URI: ${options.redirectUri}`);
  }

  const payload = {
    organizationId: options.organizationId,
    userId: options.userId,
    provider: options.provider,
    redirectUri: options.redirectUri,
    codeVerifier: options.codeVerifier || '',
    timestamp: Date.now(),
  };

  return signOAuthState(payload);
}

/**
 * Validates the state parameter returned from an OAuth provider callback
 */
export function validateOAuthCallbackState(stateString: string): {
  organizationId: string;
  userId: string;
  provider: EmailProviderName;
  redirectUri: string;
  codeVerifier: string;
} {
  const payload = verifyOAuthState(stateString);

  if (!payload.organizationId || !payload.provider || !payload.redirectUri) {
    throw new Error('OAuth state missing required fields');
  }

  return {
    organizationId: payload.organizationId,
    userId: payload.userId || '',
    provider: payload.provider as EmailProviderName,
    redirectUri: payload.redirectUri,
    codeVerifier: payload.codeVerifier || '',
  };
}
