const fs = require('fs');
const path = require('path');

const filePath = path.resolve(__dirname, '..', '.env.staging.local');
if (!fs.existsSync(filePath)) {
  console.log(JSON.stringify({ exists: false }));
  process.exit(1);
}

const content = fs.readFileSync(filePath, 'utf8');
const env = {};
for (const line of content.split('\n')) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const idx = trimmed.indexOf('=');
  if (idx !== -1) {
    const k = trimmed.substring(0, idx).trim();
    const v = trimmed.substring(idx + 1).trim().replace(/^["']|["']$/g, '');
    env[k] = v;
  }
}

const authSecret = env['AUTH_SECRET'] || '';
const cronSecret = env['CRON_SECRET'] || '';
const stagingPassword = env['STAGING_ACCESS_PASSWORD'] || '';

const results = {
  fileFound: true,
  authSecret: {
    present: Boolean(authSecret),
    length: authSecret.length,
    isHex: /^[0-9a-fA-F]+$/.test(authSecret),
    valid: authSecret.length >= 32 && !authSecret.includes('development'),
  },
  cronSecret: {
    present: Boolean(cronSecret),
    length: cronSecret.length,
    isHex: /^[0-9a-fA-F]+$/.test(cronSecret),
    valid: cronSecret.length >= 16 && !cronSecret.includes('development'),
  },
  stagingPassword: {
    present: Boolean(stagingPassword),
    length: stagingPassword.length,
    isBase64Url: /^[A-Za-z0-9_-]+$/.test(stagingPassword),
    valid: stagingPassword.length >= 16,
  },
};

console.log(JSON.stringify(results, null, 2));
