/**
 * Isolated Test Database Provisioning Script
 * Creates a clean, isolated SQLite test database with schema initialized
 * and deterministic seed data, strictly outside of prisma/dev.db.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const DEV_DB_PATH = path.resolve(PROJECT_ROOT, 'prisma', 'dev.db');
const TEST_DB_DIR = path.resolve(PROJECT_ROOT, 'test-db');
const TEST_DB_PATH = path.resolve(TEST_DB_DIR, 'test.db');

// Explicit safety guard
if (TEST_DB_PATH.toLowerCase() === DEV_DB_PATH.toLowerCase()) {
  console.error('[FATAL] Test database path resolved to dev.db! Aborting to prevent data loss.');
  process.exit(1);
}

if (!fs.existsSync(TEST_DB_DIR)) {
  fs.mkdirSync(TEST_DB_DIR, { recursive: true });
}

// Ensure test database starts fresh
if (fs.existsSync(TEST_DB_PATH)) {
  fs.unlinkSync(TEST_DB_PATH);
}

console.log('[ISOLATED TEST DB] Initializing fresh schema in:', TEST_DB_PATH);

// Run prisma db push with isolated DATABASE_URL
const testDbUrl = `file:${TEST_DB_PATH.replace(/\\/g, '/')}`;

try {
  execSync(`npx prisma db push --skip-generate --schema=prisma/schema.prisma`, {
    cwd: PROJECT_ROOT,
    env: {
      ...process.env,
      DATABASE_URL: testDbUrl,
    },
    stdio: 'inherit',
  });
  console.log('[ISOLATED TEST DB] Schema successfully pushed to test database.');
} catch (err) {
  console.error('[ISOLATED TEST DB] Failed to push schema to test database:', err);
  process.exit(1);
}

// Seed isolated database with deterministic test organization and user
async function seedTestDb() {
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient({
    datasources: {
      db: { url: testDbUrl },
    },
  });

  try {
    const crypto = require('crypto');
    function hashPassword(password) {
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.scryptSync(password, salt, 64).toString('hex');
      return `${salt}:${hash}`;
    }

    // 1. Create Organization
    const org = await prisma.organization.create({
      data: {
        name: 'Rush Logistics Test Carrier',
        slug: 'rush-logistics',
        email: 'dispatch@rushlogistics.com',
        phone: '(800) 555-RUSH',
        dotNumber: 'USDOT-3948120',
        mcNumber: 'MC-984210',
        address: '100 South Wacker Dr, Chicago, IL 60606',
      },
    });

    // 2. Create User
    const user = await prisma.user.create({
      data: {
        name: 'Primary Dispatcher',
        email: 'dispatcher@rushdispatch.com',
        passwordHash: hashPassword('RushDispatch2026!'),
        role: 'DISPATCHER',
        memberships: {
          create: {
            organizationId: org.id,
            role: 'ADMIN',
          },
        },
      },
    });

    // 3. Create Subscription (Grandfathered Enterprise for test)
    await prisma.subscription.create({
      data: {
        organizationId: org.id,
        planId: 'ENTERPRISE',
        status: 'ACTIVE',
        provider: 'MOCK',
        providerSubscriptionId: `test-sub-${Date.now()}`,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });

    await prisma.billingCustomer.create({
      data: {
        organizationId: org.id,
        provider: 'MOCK',
        providerCustomerId: `test-cust-${org.id}`,
        billingEmail: 'dispatch@rushlogistics.com',
      },
    });

    // 4. Create Baseline Truck
    await prisma.truck.create({
      data: {
        organizationId: org.id,
        unitNumber: 'T-101',
        name: 'Freightliner Cascadia #101',
        truckType: 'Semi Sleeper',
        equipmentType: 'DRY_VAN',
        trailerType: '53ft Dry Van Standard',
        payloadCapacityLbs: 45000,
        currentLocationCity: 'Chicago',
        currentLocationState: 'IL',
        homeBaseCity: 'Chicago',
        homeBaseState: 'IL',
        status: 'AVAILABLE',
        maxDeadheadMiles: 150,
        fuelMpg: 6.8,
        driverCostPerMile: 0.65,
      },
    });

    // 5. Create Baseline Driver
    await prisma.driver.create({
      data: {
        organizationId: org.id,
        fullName: 'Marcus Vance',
        phone: '(312) 555-0144',
        email: 'mvance@rushdispatch.com',
        isAvailable: true,
        currentLocation: 'Chicago, IL',
        homeBase: 'Chicago, IL',
      },
    });

    // 6. Create Baseline Load
    await prisma.load.create({
      data: {
        organizationId: org.id,
        refNumber: 'CHR-884920',
        brokerageCompany: 'C.H. Robinson',
        brokerName: 'Sarah Jenkins',
        originCity: 'Chicago',
        originState: 'IL',
        destinationCity: 'Dallas',
        destinationState: 'TX',
        pickupDate: '2026-10-25',
        deliveryDate: '2026-10-27',
        equipmentRequired: 'DRY_VAN',
        weightLbs: 42000,
        commodity: 'General Freight',
        loadedMiles: 920,
        offeredRate: 2850,
        rawListingText: 'Direct test load entry',
        status: 'UNDER_REVIEW',
      },
    });

    console.log('[ISOLATED TEST DB] Seeded successfully with test organization, user, truck, driver, and load.');
  } finally {
    await prisma.$disconnect();
  }
}

seedTestDb().catch((err) => {
  console.error('[ISOLATED TEST DB] Seed error:', err);
  process.exit(1);
});
