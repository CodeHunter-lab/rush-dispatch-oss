/**
 * Rush Dispatch — Prisma Client Preparation Script
 * Detects database provider from environment and generates the correct Prisma Client.
 * Supports SQLite for local development and PostgreSQL for staging/production CI.
 */
const { execSync } = require('child_process');
const path = require('path');

function detectProvider() {
  const provider = (process.env.DATABASE_PROVIDER || '').toLowerCase();
  if (provider === 'postgresql' || provider === 'postgres') {
    return 'postgresql';
  }

  const url = process.env.DATABASE_URL || process.env.POSTGRES_PRISMA_URL || '';
  if (url.startsWith('postgresql:') || url.startsWith('postgres:')) {
    return 'postgresql';
  }

  return 'sqlite';
}

const provider = detectProvider();
const schemaFile = provider === 'postgresql' 
  ? 'prisma/schema.postgresql.prisma' 
  : 'prisma/schema.prisma';

console.log(`[Prisma Client Generator] Detected target provider: ${provider.toUpperCase()}`);
console.log(`[Prisma Client Generator] Loading schema: ${schemaFile}`);

try {
  execSync(`npx prisma generate --schema=${schemaFile}`, {
    cwd: path.resolve(__dirname, '..'),
    stdio: 'inherit',
    env: process.env,
  });
  console.log(`[Prisma Client Generator] Successfully generated Prisma Client for ${provider.toUpperCase()}`);
} catch (error) {
  console.error(`[Prisma Client Generator] Generation failed for ${provider.toUpperCase()}:`, error);
  process.exit(1);
}
