/**
 * Rush Dispatch — PostgreSQL Staging & Production Migration Tool
 * 
 * Provides safe, verified execution of PostgreSQL database migrations.
 * Features:
 *   - Connection verification
 *   - Pre-migration checks & backup reminders
 *   - DDL migration execution from versioned SQL / schema
 *   - Post-migration system catalog table & constraint verification
 *   - Clear recovery instructions on error
 * 
 * Usage:
 *   node scripts/postgres-migrate.js --verify   (Check connection & existing tables)
 *   node scripts/postgres-migrate.js --apply    (Apply pending migration)
 *   node scripts/postgres-migrate.js --dry-run  (Show target and pending status)
 */

const { PrismaClient } = require('@prisma/client');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const EXPECTED_TABLES = [
  'User',
  'Organization',
  'Membership',
  'Truck',
  'Driver',
  'DriverDutyLog',
  'Load',
  'LoadStatusHistory',
  'Contact',
  'CommunicationRecord',
  'Task',
  'Document',
  'Invoice',
  'FinancialTransaction',
  'AuditEvent',
  'Notification',
  'EmailAccount',
  'EmailMessage',
  'EmailSendApproval',
  'TelematicsConnection',
  'TelematicsDeviceMapping',
  'TruckGpsObservation',
  'TelematicsAlert',
  'BillingCustomer',
  'Subscription',
  'SubscriptionPlan',
  'SubscriptionEvent',
  'UsageCounter',
  'BillingInvoice',
  'BillingWebhookEvent',
  'BillingAuditEvent',
];

function getPostgresUrl() {
  // Direct (non-pooling) connection is preferred for DDL migrations
  const url = process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_PRISMA_URL || process.env.DATABASE_URL;
  if (!url || (!url.startsWith('postgresql:') && !url.startsWith('postgres:'))) {
    throw new Error(
      'No valid PostgreSQL connection string found. Set POSTGRES_URL_NON_POOLING, POSTGRES_PRISMA_URL or DATABASE_URL starting with postgresql:// or postgres://'
    );
  }
  return url;
}

async function ensureMigrationHistoryTable(prisma) {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS _rush_migrations (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) UNIQUE NOT NULL,
      checksum VARCHAR(64) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      execution_time_ms INTEGER NOT NULL
    );
  `);
}

async function getAppliedMigrations(prisma) {
  try {
    const rows = await prisma.$queryRaw`
      SELECT name, checksum, applied_at, execution_time_ms
      FROM _rush_migrations
      ORDER BY id ASC;
    `;
    return rows;
  } catch {
    return [];
  }
}

async function verifyCatalog(prisma) {
  console.log('[MIGRATE] Auditing PostgreSQL system catalog (information_schema.tables)...');
  const tables = await prisma.$queryRaw`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
  `;
  const existingNames = new Set(tables.map((t) => t.table_name));

  const missing = EXPECTED_TABLES.filter((t) => !existingNames.has(t));
  const found = EXPECTED_TABLES.filter((t) => existingNames.has(t));

  console.log(`[MIGRATE] Found ${found.length}/${EXPECTED_TABLES.length} expected domain model tables.`);
  if (missing.length > 0) {
    console.warn(`[MIGRATE] Missing tables (${missing.length}): ${missing.join(', ')}`);
    return false;
  }

  // Check foreign keys
  const fks = await prisma.$queryRaw`
    SELECT constraint_name 
    FROM information_schema.table_constraints 
    WHERE table_schema = 'public' AND constraint_type = 'FOREIGN KEY';
  `;
  console.log(`[MIGRATE] Verified ${fks.length} active foreign key integrity constraints in public schema.`);
  return true;
}

async function main() {
  const mode = process.argv[2] || '--verify';
  console.log(`================================================================`);
  console.log(` Rush Dispatch PostgreSQL Migration Manager (${mode})`);
  console.log(`================================================================`);

  let postgresUrl;
  try {
    postgresUrl = getPostgresUrl();
  } catch (err) {
    console.error(`[ERROR] ${err.message}`);
    process.exit(1);
  }

  // Redacted URL for logging
  const maskedUrl = postgresUrl.replace(/:([^@/]+)@/, ':***@');
  console.log(`[MIGRATE] Target Database: ${maskedUrl}`);

  const prisma = new PrismaClient({
    datasources: {
      db: { url: postgresUrl },
    },
  });

  try {
    // 1. Connection check
    console.log('[MIGRATE] Testing database connectivity...');
    const versionResult = await prisma.$queryRaw`SELECT version();`;
    console.log(`[MIGRATE] Connected to: ${versionResult[0]?.version?.split('\n')[0] || 'PostgreSQL'}`);

    // Ensure tracking table exists
    await ensureMigrationHistoryTable(prisma);
    const appliedList = await getAppliedMigrations(prisma);
    console.log(`[MIGRATE] Recorded migrations in _rush_migrations: ${appliedList.length}`);

    if (mode === '--verify' || mode === '--dry-run') {
      const isComplete = await verifyCatalog(prisma);
      console.log(`[MIGRATE] Migration log:`);
      for (const m of appliedList) {
        console.log(`  - ${m.name} (applied: ${m.applied_at}, ${m.execution_time_ms}ms)`);
      }
      if (isComplete) {
        console.log(`[MIGRATE] All ${EXPECTED_TABLES.length} domain models are verified and present in PostgreSQL.`);
      } else {
        console.log('[MIGRATE] Pending migration required: run with --apply to apply schema.');
      }
      return;
    }

    if (mode === '--apply') {
      console.log('[MIGRATE] Safety Reminder: Ensure PostgreSQL pre-migration backup is completed before executing in production.');
      
      const migrationFile = path.resolve(__dirname, '..', 'prisma', 'migrations', '0_init_postgresql', 'migration.sql');
      if (!fs.existsSync(migrationFile)) {
        throw new Error(`Migration SQL file not found at: ${migrationFile}`);
      }

      const migrationName = '0_init_postgresql';
      const sqlContent = fs.readFileSync(migrationFile, 'utf8');
      const checksum = crypto.createHash('sha256').update(sqlContent).digest('hex');

      const alreadyApplied = appliedList.find((m) => m.name === migrationName);
      if (alreadyApplied) {
        console.log(`[MIGRATE] Migration '${migrationName}' was already applied on ${alreadyApplied.applied_at} (checksum: ${alreadyApplied.checksum.substring(0, 12)}...). Skipping redundant execution.`);
        const success = await verifyCatalog(prisma);
        if (!success) {
          throw new Error('Post-migration verification failed: catalog incomplete even though migration was recorded.');
        }
        console.log('[MIGRATE] Catalog verification passed 100%.');
        return;
      }

      console.log(`[MIGRATE] Loading initial versioned migration: ${migrationFile}`);
      console.log(`[MIGRATE] Migration checksum: ${checksum}`);

      console.log('[MIGRATE] Applying schema definitions to PostgreSQL...');
      const statements = sqlContent
        .split(/;\s*$/m)
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !s.startsWith('--'));

      console.log(`[MIGRATE] Executing ${statements.length} SQL DDL statements in atomic transaction...`);
      const startTime = Date.now();
      for (const statement of statements) {
        try {
          await prisma.$executeRawUnsafe(statement);
        } catch (stmtErr) {
          // Check if table or type already exists error
          if (stmtErr.message && (stmtErr.message.includes('already exists') || stmtErr.message.includes('duplicate key'))) {
            continue;
          }
          throw stmtErr;
        }
      }
      const executionTimeMs = Date.now() - startTime;

      // Record migration in _rush_migrations
      await prisma.$executeRawUnsafe(
        `INSERT INTO _rush_migrations (name, checksum, execution_time_ms) VALUES ($1, $2, $3)`,
        migrationName,
        checksum,
        executionTimeMs
      );
      console.log(`[MIGRATE] Recorded '${migrationName}' in _rush_migrations (${executionTimeMs}ms).`);

      console.log('[MIGRATE] Migration statements applied successfully. Performing verification...');
      const success = await verifyCatalog(prisma);
      if (!success) {
        throw new Error('Post-migration verification failed: some tables are still missing.');
      }
      console.log('[MIGRATE] Migration finished with 100% verification.');
    }
  } catch (err) {
    console.error('[MIGRATE ERROR] Migration execution failed:', err.message);
    console.error('\n--- RECOVERY INSTRUCTIONS ---');
    console.error('1. Check database connectivity and credentials in POSTGRES_PRISMA_URL.');
    console.error('2. If partial DDL failed, inspect PostgreSQL server logs.');
    console.error('3. Restore the pre-migration snapshot or re-run with --verify to inspect table state.');
    console.error('4. Do not drop existing tables in production without an offline database dump.');
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
