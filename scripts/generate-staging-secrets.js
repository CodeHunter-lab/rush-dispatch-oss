/**
 * Rush Dispatch — Secure Staging Credential Generator
 * Generates cryptographically secure secrets for staging deployment.
 * Never outputs secret values to terminal or logs.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TARGET_ENV_FILE = path.resolve(__dirname, '..', '.env.staging.local');

function isSecretValid(secret, minLength = 32, forbiddenSubstring = 'development') {
  if (!secret || typeof secret !== 'string') return false;
  if (secret.length < minLength) return false;
  if (forbiddenSubstring && secret.includes(forbiddenSubstring)) return false;
  return true;
}

function main() {
  console.log('[INFO] Rush Dispatch Staging Credential Generator initiating...');

  let existingContent = '';
  const existingSecrets = {};

  if (fs.existsSync(TARGET_ENV_FILE)) {
    console.log('[INFO] Existing .env.staging.local detected. Inspecting existing secrets...');
    existingContent = fs.readFileSync(TARGET_ENV_FILE, 'utf8');
    const lines = existingContent.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx !== -1) {
        const key = trimmed.substring(0, idx).trim();
        const val = trimmed.substring(idx + 1).trim().replace(/^["']|["']$/g, '');
        existingSecrets[key] = val;
      }
    }
  }

  const isRotate = process.argv.includes('--rotate');
  if (isRotate) {
    console.log('[INFO] --rotate flag detected. Forcing generation of fresh credentials...');
  }

  // 1. AUTH_SECRET (64 hex characters = 256-bit entropy)
  let authSecret = existingSecrets['AUTH_SECRET'];
  let authSecretPreserved = false;
  if (!isRotate && isSecretValid(authSecret, 32, 'development-auth-secret')) {
    authSecretPreserved = true;
  } else {
    authSecret = crypto.randomBytes(32).toString('hex');
  }

  // 2. CRON_SECRET (64 hex characters = 256-bit entropy)
  let cronSecret = existingSecrets['CRON_SECRET'];
  let cronSecretPreserved = false;
  if (!isRotate && isSecretValid(cronSecret, 32, 'development-cron-secret')) {
    cronSecretPreserved = true;
  } else {
    cronSecret = crypto.randomBytes(32).toString('hex');
  }

  // 3. STAGING_ACCESS_PASSWORD (32 base64url characters = 192-bit entropy)
  let stagingPassword = existingSecrets['STAGING_ACCESS_PASSWORD'];
  let stagingPasswordPreserved = false;
  if (!isRotate && isSecretValid(stagingPassword, 16, null)) {
    stagingPasswordPreserved = true;
  } else {
    // Generate 24 random bytes -> 32 characters in base64url (alphanumeric, -, _)
    stagingPassword = crypto.randomBytes(24).toString('base64url');
  }

  // Construct target file content
  const outputLines = [
    '# ==============================================================================',
    '# RUSH DISPATCH — STAGING ENVIRONMENT CREDENTIALS (HIGHLY CONFIDENTIAL)',
    '# NEVER COMMIT THIS FILE TO VERSION CONTROL OR EXPOSE IN LOGS',
    '# Target Staging Instance: Vercel Hobby + Neon PostgreSQL (rush-dispatch-staging)',
    '# ==============================================================================',
    '',
    '# Generated Staging Security Credentials',
    `AUTH_SECRET="${authSecret}"`,
    `CRON_SECRET="${cronSecret}"`,
    `STAGING_ACCESS_PASSWORD="${stagingPassword}"`,
    '',
    '# Application Runtime Configuration',
    'NODE_ENV="production"',
    'DATABASE_PROVIDER="POSTGRESQL"',
    'NEXT_PUBLIC_APP_NAME="Rush Dispatch"',
    'NEXT_PUBLIC_APP_URL="https://rush-dispatch.vercel.app"',
    'AUTH_URL="https://rush-dispatch.vercel.app"',
    'STRICT_AUTH_REQUIRED="true"',
    '',
    '# Zero-Cost Providers Policy ($0 Budget Enforced)',
    'AI_PROVIDER="mock"',
    'BILLING_PROVIDER="MOCK"',
    'STORAGE_PROVIDER="local"',
    'ROUTING_PROVIDER="manual"',
    '',
    '# Neon PostgreSQL Database Connection Strings',
    '# Copy the connection strings from your Neon project: rush-dispatch-staging',
    '# POSTGRES_PRISMA_URL="postgresql://..."',
    '# POSTGRES_URL_NON_POOLING="postgresql://..."',
    '# DATABASE_URL="postgresql://..."',
    '',
  ];

  fs.writeFileSync(TARGET_ENV_FILE, outputLines.join('\n'), { encoding: 'utf8', mode: 0o600 });

  // Verification report without printing any secrets
  const report = {
    destination: TARGET_ENV_FILE,
    fileCreated: fs.existsSync(TARGET_ENV_FILE),
    credentials: {
      AUTH_SECRET: {
        configured: true,
        preserved: authSecretPreserved,
        length: authSecret.length,
        validationCheck: isSecretValid(authSecret, 32, 'development-auth-secret'),
      },
      CRON_SECRET: {
        configured: true,
        preserved: cronSecretPreserved,
        length: cronSecret.length,
        validationCheck: isSecretValid(cronSecret, 32, 'development-cron-secret'),
      },
      STAGING_ACCESS_PASSWORD: {
        configured: true,
        preserved: stagingPasswordPreserved,
        length: stagingPassword.length,
        validationCheck: isSecretValid(stagingPassword, 16, null),
      },
    },
  };

  console.log('[SUCCESS] Staging credentials safely secured.');
  console.log(JSON.stringify(report, null, 2));
}

main();
