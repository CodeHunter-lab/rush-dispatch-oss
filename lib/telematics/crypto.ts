import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 96-bit IV standard for GCM
const AUTH_TAG_LENGTH = 16; // 128-bit authentication tag

/**
 * Resolves the 32-byte master telematics encryption key.
 * Fails closed if no secure key can be derived.
 */
function getTelematicsMasterKey(): Buffer {
  const customKey = process.env.TELEMATICS_ENCRYPTION_KEY || process.env.EMAIL_ENCRYPTION_KEY;
  if (customKey && customKey.length >= 32) {
    return crypto.createHash('sha256').update(customKey).digest();
  }

  const authSecret = process.env.AUTH_SECRET;
  if (authSecret && authSecret.length >= 16) {
    return crypto.createHash('sha256').update(`rush-dispatch-telematics-encryption:${authSecret}`).digest();
  }

  // Fail closed in production
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Security violation: TELEMATICS_ENCRYPTION_KEY or AUTH_SECRET is required for encrypted telematics credential storage');
  }

  // Development/Test fallback key
  return crypto.createHash('sha256').update('rush-dispatch-telematics-dev-key-32b').digest();
}

/**
 * Encrypts sensitive string (API Key, OAuth tokens, client secrets) using AES-256-GCM.
 * Output format: "ivHex:ciphertextHex:authTagHex"
 */
export function encryptTelematicsSecret(plainText: string): string {
  if (!plainText) return '';

  const key = getTelematicsMasterKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });

  let encrypted = cipher.update(plainText, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const authTag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${encrypted}:${authTag.toString('hex')}`;
}

/**
 * Decrypts an AES-256-GCM encrypted telematics secret.
 * Verifies authenticity tag; throws on tamper or wrong key.
 */
export function decryptTelematicsSecret(encryptedString: string): string {
  if (!encryptedString) return '';

  const parts = encryptedString.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted secret format: expected iv:ciphertext:authTag');
  }

  const [ivHex, ciphertextHex, authTagHex] = parts;
  const key = getTelematicsMasterKey();
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');

  if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error('Invalid encryption parameter lengths for AES-256-GCM');
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(ciphertextHex, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}

/**
 * Safely masks an API key or token for display in admin UI (e.g. "sam_live_***9a8f")
 */
export function maskSecret(secret?: string | null): string {
  if (!secret) return '';
  if (secret.length <= 8) return '********';
  const prefix = secret.substring(0, 4);
  const suffix = secret.substring(secret.length - 4);
  return `${prefix}...${suffix}`;
}
