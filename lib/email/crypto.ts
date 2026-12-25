import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // Standard 96-bit IV for GCM
const AUTH_TAG_LENGTH = 16; // Standard 128-bit authentication tag

/**
 * Resolves the 32-byte master encryption key.
 * Fails closed if no secure key can be derived.
 */
function getMasterEncryptionKey(): Buffer {
  const customKey = process.env.EMAIL_ENCRYPTION_KEY;
  if (customKey && customKey.length >= 32) {
    return crypto.createHash('sha256').update(customKey).digest();
  }

  const authSecret = process.env.AUTH_SECRET;
  if (authSecret && authSecret.length >= 16) {
    return crypto.createHash('sha256').update(`rush-dispatch-token-encryption:${authSecret}`).digest();
  }

  // Fail closed in production or when no key is available
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Security violation: EMAIL_ENCRYPTION_KEY or AUTH_SECRET is required for encrypted token storage');
  }

  // Development/Test fallback key
  return crypto.createHash('sha256').update('rush-dispatch-dev-token-encryption-key-32b').digest();
}

/**
 * Encrypts sensitive string (OAuth access/refresh tokens) using AES-256-GCM
 * Returns serialized format: "ivHex:ciphertextHex:authTagHex"
 */
export function encryptToken(plainText: string): string {
  if (!plainText) return '';

  const key = getMasterEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });

  let encrypted = cipher.update(plainText, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const authTag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${encrypted}:${authTag.toString('hex')}`;
}

/**
 * Decrypts an AES-256-GCM encrypted token.
 * Verifies authenticity tag; throws on tamper or wrong key.
 */
export function decryptToken(encryptedString: string): string {
  if (!encryptedString) return '';

  const parts = encryptedString.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted token format: expected iv:ciphertext:authTag');
  }

  const [ivHex, ciphertextHex, authTagHex] = parts;
  const key = getMasterEncryptionKey();
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');

  if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error('Invalid encryption parameter lengths');
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(ciphertextHex, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}

/**
 * Generates an HMAC-SHA256 signature for a state string to prevent CSRF tampering
 */
export function signOAuthState(payload: Record<string, any>): string {
  const key = getMasterEncryptionKey();
  const serialized = JSON.stringify({ ...payload, nonce: crypto.randomBytes(16).toString('hex') });
  const signature = crypto.createHmac('sha256', key).update(serialized).digest('hex');
  const base64Payload = Buffer.from(serialized, 'utf8').toString('base64url');
  return `${base64Payload}.${signature}`;
}

/**
 * Verifies and decodes signed OAuth state; throws if signature is invalid or expired
 */
export function verifyOAuthState(stateString: string, maxAgeMs = 10 * 60 * 1000): Record<string, any> {
  const parts = stateString.split('.');
  if (parts.length !== 2) {
    throw new Error('Malformed OAuth state parameter');
  }

  const [base64Payload, signature] = parts;
  const serialized = Buffer.from(base64Payload, 'base64url').toString('utf8');
  const key = getMasterEncryptionKey();
  const expectedSignature = crypto.createHmac('sha256', key).update(serialized).digest('hex');

  const sigBuffer = Buffer.from(signature, 'hex');
  const expectedBuffer = Buffer.from(expectedSignature, 'hex');

  if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
    throw new Error('Security violation: OAuth state signature verification failed (CSRF attempt blocked)');
  }

  const parsed = JSON.parse(serialized);
  if (parsed.timestamp && Date.now() - parsed.timestamp > maxAgeMs) {
    throw new Error('OAuth state has expired. Please initiate connection again.');
  }

  return parsed;
}
