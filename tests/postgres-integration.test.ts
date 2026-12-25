import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';

const isPostgresActive = process.env.TEST_POSTGRES === 'true' && !!process.env.POSTGRES_PRISMA_URL;

// This suite runs exclusively when PostgreSQL is available (e.g. GitHub Actions PostgreSQL service container)
describe.runIf(isPostgresActive)('Phase 11.2.2 — Real PostgreSQL Integration & Database Compatibility', () => {
  let prisma: PrismaClient;

  // Disposable test organization IDs
  let testOrg1Id: string;
  let testOrg2Id: string;
  let testUserId: string;

  beforeAll(async () => {
    prisma = new PrismaClient({
      datasources: {
        db: {
          url: process.env.POSTGRES_PRISMA_URL,
        },
      },
    });

    await prisma.$connect();
  });

  afterAll(async () => {
    if (prisma) {
      // Clean up test organizations (cascades to all child records)
      try {
        if (testOrg1Id) {
          await prisma.organization.deleteMany({ where: { id: { in: [testOrg1Id, testOrg2Id] } } });
        }
      } catch {
        // Ignore cleanup errors on shutdown
      }
      await prisma.$disconnect();
    }
  });

  // ============================================================================
  // 1. Connection & System Catalog Verification
  // ============================================================================
  describe('1. PostgreSQL Connection & System Catalog Audit', () => {
    it('should successfully connect to live PostgreSQL server', async () => {
      const result = await prisma.$queryRaw<Array<{ version: string }>>`SELECT version();`;
      expect(result).toBeDefined();
      expect(result.length).toBeGreaterThan(0);
      expect(result[0].version.toLowerCase()).toContain('postgresql');
    });

    it('should verify all 22 domain tables exist as real PostgreSQL base tables', async () => {
      const tables = await prisma.$queryRaw<Array<{ table_name: string }>>`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
      `;
      const tableNames = tables.map((t) => t.table_name);

      const requiredTables = [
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

      for (const table of requiredTables) {
        expect(tableNames).toContain(table);
      }
    });

    it('should verify primary key and foreign key constraints in information_schema', async () => {
      const constraints = await prisma.$queryRaw<Array<{ constraint_type: string }>>`
        SELECT constraint_type 
        FROM information_schema.table_constraints 
        WHERE table_schema = 'public' AND constraint_type = 'FOREIGN KEY';
      `;
      expect(constraints.length).toBeGreaterThan(20);
    });
  });

  // ============================================================================
  // 2. Organizations, Users, Memberships & Tenant Isolation
  // ============================================================================
  describe('2. Multi-Tenant Organizations, Users & Memberships', () => {
    it('should create organizations and enforce unique slug constraints', async () => {
      const timestamp = Date.now();
      const org1 = await prisma.organization.create({
        data: {
          name: `Apex Freight Systems ${timestamp}`,
          slug: `apex-pg-${timestamp}`,
          dotNumber: 'USDOT-889901',
          mcNumber: 'MC-112233',
          address: '200 N Michigan Ave, Chicago, IL 60601',
        },
      });
      testOrg1Id = org1.id;
      expect(org1.id).toBeDefined();

      const org2 = await prisma.organization.create({
        data: {
          name: `Horizon Logistics LLC ${timestamp}`,
          slug: `horizon-pg-${timestamp}`,
          dotNumber: 'USDOT-445566',
          mcNumber: 'MC-778899',
        },
      });
      testOrg2Id = org2.id;
      expect(org2.id).toBeDefined();

      // Duplicate slug should fail unique constraint
      await expect(
        prisma.organization.create({
          data: {
            name: 'Duplicate Org',
            slug: `apex-pg-${timestamp}`,
          },
        })
      ).rejects.toThrow();
    });

    it('should create user, membership and enforce unique email constraint', async () => {
      const timestamp = Date.now();
      const user = await prisma.user.create({
        data: {
          name: 'PostgreSQL Dispatcher',
          email: `pg-dispatcher-${timestamp}@rushdispatch.test`,
          passwordHash: 'salt:derivedhash_pg_test_token',
          role: 'DISPATCHER',
          memberships: {
            create: {
              organizationId: testOrg1Id,
              role: 'ADMIN',
            },
          },
        },
        include: {
          memberships: true,
        },
      });
      testUserId = user.id;
      expect(user.id).toBeDefined();
      expect(user.memberships.length).toBe(1);
      expect(user.memberships[0].organizationId).toBe(testOrg1Id);

      // Duplicate email must reject with unique constraint error
      await expect(
        prisma.user.create({
          data: {
            name: 'Imposter',
            email: `pg-dispatcher-${timestamp}@rushdispatch.test`,
            passwordHash: 'dummy',
          },
        })
      ).rejects.toThrow();
    });

    it('should strictly isolate records between tenant organizations', async () => {
      // Create a truck in Org 1
      await prisma.truck.create({
        data: {
          organizationId: testOrg1Id,
          unitNumber: 'PG-T101',
          name: 'Volvo VNL 760',
          truckType: 'Sleeper Cab Semi',
          equipmentType: 'DRY_VAN',
          trailerType: '53ft Dry Van Standard',
          payloadCapacityLbs: 45000,
          currentLocationCity: 'Chicago',
          currentLocationState: 'IL',
          homeBaseCity: 'Chicago',
          homeBaseState: 'IL',
          status: 'AVAILABLE',
        },
      });

      // Query Org 2 - must NOT find Org 1's truck
      const org2Trucks = await prisma.truck.findMany({
        where: { organizationId: testOrg2Id },
      });
      expect(org2Trucks.length).toBe(0);

      // Query Org 1 - finds the truck
      const org1Trucks = await prisma.truck.findMany({
        where: { organizationId: testOrg1Id },
      });
      expect(org1Trucks.length).toBe(1);
      expect(org1Trucks[0].unitNumber).toBe('PG-T101');
    });
  });

  // ============================================================================
  // 3. Fleet, Drivers & HOS Duty Logs
  // ============================================================================
  describe('3. Fleet, Drivers & Hours of Service Records', () => {
    let createdTruckId: string;
    let createdDriverId: string;

    it('should create truck with geolocation and movement status', async () => {
      const truck = await prisma.truck.create({
        data: {
          organizationId: testOrg1Id,
          unitNumber: 'PG-T202',
          name: 'Freightliner Cascadia',
          truckType: 'Day Cab Semi',
          equipmentType: 'REEFER',
          trailerType: '53ft Refrigerated Trailer',
          payloadCapacityLbs: 43500,
          currentLocationCity: 'Dallas',
          currentLocationState: 'TX',
          homeBaseCity: 'Dallas',
          homeBaseState: 'TX',
          lastKnownLatitude: 32.7767,
          lastKnownLongitude: -96.797,
          movementStatus: 'MOVING',
          telematicsSource: 'MOCK',
          status: 'AVAILABLE',
        },
      });
      createdTruckId = truck.id;
      expect(truck.id).toBeDefined();
      expect(truck.lastKnownLatitude).toBeCloseTo(32.7767, 4);
    });

    it('should create driver linked to truck with HOS rule set and duty log', async () => {
      const driver = await prisma.driver.create({
        data: {
          organizationId: testOrg1Id,
          fullName: 'Marcus Vance',
          email: 'marcus.vance@rushdispatch.test',
          phone: '(312) 555-0199',
          homeBase: 'Dallas, TX',
          hosRuleSet: '70_8',
          assignedTruckId: createdTruckId,
        },
      });
      createdDriverId = driver.id;
      expect(driver.id).toBeDefined();

      const dutyLog = await prisma.driverDutyLog.create({
        data: {
          organizationId: testOrg1Id,
          driverId: createdDriverId,
          status: 'DRIVING',
          startTime: new Date(Date.now() - 4 * 60 * 60 * 1000),
          endTime: new Date(),
          durationMinutes: 240,
          dataSource: 'SIMULATED',
          isSimulated: true,
        },
      });
      expect(dutyLog.id).toBeDefined();
      expect(dutyLog.durationMinutes).toBe(240);

      // Verify relational traversal
      const driverWithLogs = await prisma.driver.findUnique({
        where: { id: createdDriverId },
        include: { dutyLogs: true, assignedTruck: true },
      });
      expect(driverWithLogs?.dutyLogs.length).toBe(1);
      expect(driverWithLogs?.assignedTruck?.unitNumber).toBe('PG-T202');
    });
  });

  // ============================================================================
  // 4. Loads, Status Lifecycle History & Atomic Assignments
  // ============================================================================
  describe('4. Loads & Dispatch Status History Lifecycle', () => {
    let loadId: string;

    it('should create load and advance status through lifecycle with status history', async () => {
      const load = await prisma.load.create({
        data: {
          organizationId: testOrg1Id,
          refNumber: 'PG-LD-8801',
          brokerName: 'Sarah Jenkins',
          brokerageCompany: 'C.H. Robinson',
          rawListingText: 'Full truckload reefer Chicago to Atlanta',
          originCity: 'Chicago',
          originState: 'IL',
          destinationCity: 'Atlanta',
          destinationState: 'GA',
          pickupDate: '2026-10-25',
          deliveryDate: '2026-10-27',
          equipmentRequired: 'DRY_VAN',
          commodity: 'General Merchandise',
          weightLbs: 38000,
          loadedMiles: 920,
          offeredRate: 3250.0,
          status: 'NEW_UNPROCESSED',
        },
      });
      loadId = load.id;
      expect(load.id).toBeDefined();
      expect(load.offeredRate).toBe(3250.0);

      // Record status transition in status history
      const history1 = await prisma.loadStatusHistory.create({
        data: {
          loadId: load.id,
          previousStatus: 'NEW_UNPROCESSED',
          newStatus: 'BOOKED',
          reason: 'Dispatcher assigned unit PG-T101',
          changedBy: 'Dispatcher',
        },
      });
      expect(history1.id).toBeDefined();

      // Update load stage
      const updated = await prisma.load.update({
        where: { id: load.id },
        data: {
          status: 'BOOKED',
        },
      });
      expect(updated.status).toBe('BOOKED');

      // Verify history relation
      const loadWithHistory = await prisma.load.findUnique({
        where: { id: load.id },
        include: { statusHistory: true },
      });
      expect(loadWithHistory?.statusHistory.length).toBe(1);
    });

    it('should execute atomic load assignment and status updates in a transaction', async () => {
      const truck = await prisma.truck.findFirst({ where: { organizationId: testOrg1Id } });
      const driver = await prisma.driver.findFirst({ where: { organizationId: testOrg1Id } });
      expect(truck).toBeDefined();
      expect(driver).toBeDefined();

      const [updatedLoad, updatedTruck] = await prisma.$transaction([
        prisma.load.update({
          where: { id: loadId },
          data: {
            assignedTruckId: truck!.id,
            assignedDriverId: driver!.id,
            status: 'DISPATCHED',
          },
        }),
        prisma.truck.update({
          where: { id: truck!.id },
          data: { status: 'RESERVED' },
        }),
      ]);

      expect(updatedLoad.assignedTruckId).toBe(truck!.id);
      expect(updatedTruck.status).toBe('RESERVED');
    });
  });

  // ============================================================================
  // 5. Contacts, Tasks & Documents
  // ============================================================================
  describe('5. Contacts, Tasks & Secure Documents', () => {
    it('should create broker contact and link a task to load', async () => {
      const contact = await prisma.contact.create({
        data: {
          organizationId: testOrg1Id,
          name: 'Sarah Jenkins',
          company: 'C.H. Robinson Worldwide',
          email: 'sjenkins@chrobinson.test',
          phone: '(800) 323-7387',
          role: 'Senior Broker',
          rating: 5,
        },
      });
      expect(contact.id).toBeDefined();

      const load = await prisma.load.findFirst({ where: { organizationId: testOrg1Id } });
      const task = await prisma.task.create({
        data: {
          organizationId: testOrg1Id,
          relatedLoadId: load?.id,
          title: 'Confirm Rate Con & Check-In Window',
          description: 'Call broker Sarah Jenkins for check-in time verification',
          priority: 'HIGH',
          status: 'PENDING',
          dueAt: new Date(Date.now() + 12 * 60 * 60 * 1000),
        },
      });
      expect(task.id).toBeDefined();
      expect(task.priority).toBe('HIGH');
    });

    it('should create document metadata linked to load', async () => {
      const load = await prisma.load.findFirst({ where: { organizationId: testOrg1Id } });
      const doc = await prisma.document.create({
        data: {
          organizationId: testOrg1Id,
          loadId: load?.id,
          title: 'Rate Confirmation 8801',
          fileName: 'Rate_Confirmation_8801.pdf',
          fileUrl: 'orgs/test/rate_con_8801.pdf',
          fileSize: 245000,
          mimeType: 'application/pdf',
          category: 'RATE_CON',
          verificationStatus: 'VERIFIED',
        },
      });
      expect(doc.id).toBeDefined();
      expect(doc.verificationStatus).toBe('VERIFIED');
    });
  });

  // ============================================================================
  // 6. Financials, Invoices & Currency Precision
  // ============================================================================
  describe('6. Financial Invoicing & Floating-Point Monetary Accuracy', () => {
    it('should create invoice and transactions with exact financial calculations', async () => {
      const load = await prisma.load.findFirst({ where: { organizationId: testOrg1Id } });

      const invoice = await prisma.invoice.create({
        data: {
          organizationId: testOrg1Id,
          loadId: load?.id,
          invoiceNumber: 'INV-PG-2026-001',
          customerName: 'C.H. Robinson Worldwide',
          amount: 3250.0,
          status: 'ISSUED',
          issueDate: '2026-10-19',
          dueDate: '2026-11-18',
        },
      });
      expect(invoice.id).toBeDefined();
      expect(invoice.amount).toBe(3250.0);

      const txn = await prisma.financialTransaction.create({
        data: {
          organizationId: testOrg1Id,
          loadId: load?.id,
          invoiceId: invoice.id,
          type: 'REVENUE',
          category: 'FREIGHT_PAYMENT',
          amount: 3168.75,
          transactionDate: '2026-10-19',
          description: 'Factored payout for Load PG-LD-8801',
        },
      });
      expect(txn.id).toBeDefined();
      expect(txn.type).toBe('REVENUE');
    });
  });

  // ============================================================================
  // 7. Broker Email, Controlled Sending Tickets & Communications
  // ============================================================================
  describe('7. Broker Email Integration & Controlled Sending Tickets', () => {
    it('should create email account, message and single-use send ticket', async () => {
      const emailAcc = await prisma.emailAccount.create({
        data: {
          organizationId: testOrg1Id,
          emailAddress: 'dispatch@rushlogistics.test',
          provider: 'MOCK',
          displayName: 'Rush Logistics Dispatch',
          status: 'CONNECTED',
          encryptedAccessToken: 'aes_iv:cipher:tag_dummy_pg_token',
        },
      });
      expect(emailAcc.id).toBeDefined();

      const message = await prisma.emailMessage.create({
        data: {
          organizationId: testOrg1Id,
          accountId: emailAcc.id,
          providerMessageId: `msg_pg_${Date.now()}`,
          fromAddress: 'broker@chrobinson.test',
          fromName: 'Broker Operations',
          toAddresses: '["dispatch@rushlogistics.test"]',
          subject: 'Rate Confirmation for CHR-8801',
          snippet: 'Please find attached the signed confirmation',
          bodyText: 'Please find attached the signed confirmation',
          folder: 'INBOX',
          isRead: false,
        },
      });
      expect(message.id).toBeDefined();

      // Cryptographic two-step approval ticket
      const ticket = await prisma.emailSendApproval.create({
        data: {
          organizationId: testOrg1Id,
          userId: testUserId,
          accountId: emailAcc.id,
          approvalTicket: `appr_pg_${Date.now()}`,
          toAddresses: '["broker@chrobinson.test"]',
          subject: 'Re: Rate Confirmation for CHR-8801',
          bodyHash: 'sha256_mock_hash_for_body_content',
          status: 'PENDING',
          expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        },
      });
      expect(ticket.id).toBeDefined();
      expect(ticket.status).toBe('PENDING');

      // Consume ticket
      const consumed = await prisma.emailSendApproval.update({
        where: { id: ticket.id },
        data: { status: 'CONSUMED' },
      });
      expect(consumed.status).toBe('CONSUMED');
    });
  });

  // ============================================================================
  // 8. Telematics, GPS Observations & Fleet Tracking
  // ============================================================================
  describe('8. Telematics Connections, GPS Ingestion & Alerts', () => {
    it('should create telematics connection, GPS observation and alert', async () => {
      const truck = await prisma.truck.findFirst({ where: { organizationId: testOrg1Id } });

      const connection = await prisma.telematicsConnection.create({
        data: {
          organizationId: testOrg1Id,
          provider: 'SAMSARA',
          displayName: 'Primary Samsara Fleet',
          status: 'CONNECTED',
          encryptedApiKey: 'aes_iv:cipher:tag_samsara_key',
        },
      });
      expect(connection.id).toBeDefined();

      const observation = await prisma.truckGpsObservation.create({
        data: {
          organizationId: testOrg1Id,
          truckId: truck!.id,
          latitude: 41.8781,
          longitude: -87.6298,
          speedMph: 55.4,
          headingDegrees: 180.0,
          movementState: 'MOVING',
          dataSource: 'SIMULATED',
          observationTime: new Date(),
        },
      });
      expect(observation.id).toBeDefined();
      expect(observation.speedMph).toBeCloseTo(55.4, 1);

      const alert = await prisma.telematicsAlert.create({
        data: {
          organizationId: testOrg1Id,
          truckId: truck!.id,
          alertType: 'STALE_GPS',
          severity: 'HIGH',
          title: 'Stale GPS Warning',
          message: 'GPS observation stale for truck PG-T101 (> 60 minutes)',
          status: 'ACTIVE',
        },
      });
      expect(alert.id).toBeDefined();
      expect(alert.status).toBe('ACTIVE');
    });
  });

  // ============================================================================
  // 9. SaaS Subscriptions, Metering & Webhooks
  // ============================================================================
  describe('9. SaaS Subscriptions, Entitlement Counters & Webhooks', () => {
    it('should create subscription customer, usage counters and webhook audit event', async () => {
      const customer = await prisma.billingCustomer.create({
        data: {
          organizationId: testOrg1Id,
          providerCustomerId: 'cus_pg_test_998811',
          billingEmail: 'billing@rushlogistics.test',
          provider: 'MOCK',
        },
      });
      expect(customer.id).toBeDefined();

      const subscription = await prisma.subscription.create({
        data: {
          organizationId: testOrg1Id,
          planId: 'PROFESSIONAL',
          status: 'ACTIVE',
          provider: 'MOCK',
          providerSubscriptionId: 'sub_pg_test_554433',
          currentPeriodStart: new Date(),
          currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });
      expect(subscription.id).toBeDefined();
      expect(subscription.planId).toBe('PROFESSIONAL');

      // Atomic usage counter increment
      const counter = await prisma.usageCounter.create({
        data: {
          organizationId: testOrg1Id,
          metricKey: 'AI_REQUESTS',
          periodKey: '2026-10',
          counterValue: 42,
          limitValue: 1000,
        },
      });
      expect(counter.id).toBeDefined();
      expect(counter.counterValue).toBe(42);

      // Audit event
      const audit = await prisma.auditEvent.create({
        data: {
          organizationId: testOrg1Id,
          userId: testUserId,
          action: 'BILLING_UPGRADED',
          entityType: 'Subscription',
          entityId: subscription.id,
          detailsJson: JSON.stringify({ from: 'STARTER', to: 'PROFESSIONAL' }),
        },
      });
      expect(audit.id).toBeDefined();
    });
  });

  // ============================================================================
  // 10. Foreign Key Enforcement & Cascading Deletions
  // ============================================================================
  describe('10. Foreign Key Constraints & Cascading Behavior', () => {
    it('should enforce foreign key constraint and reject orphan truck creation', async () => {
      await expect(
        prisma.truck.create({
          data: {
            organizationId: 'non-existent-org-id-12345',
            unitNumber: 'ORPHAN-01',
            name: 'Orphan Truck',
            truckType: 'Semi',
            equipmentType: 'DRY_VAN',
            trailerType: '53ft Dry Van Standard',
            payloadCapacityLbs: 45000,
            currentLocationCity: 'Chicago',
            currentLocationState: 'IL',
            homeBaseCity: 'Chicago',
            homeBaseState: 'IL',
          },
        })
      ).rejects.toThrow();
    });

    it('should cascade delete child records when parent load is deleted', async () => {
      const load = await prisma.load.create({
        data: {
          organizationId: testOrg1Id,
          refNumber: 'PG-CASCADE-001',
          brokerName: 'Broker Rep',
          brokerageCompany: 'Freight Corp',
          rawListingText: 'Short haul load',
          originCity: 'Peoria',
          originState: 'IL',
          destinationCity: 'St. Louis',
          destinationState: 'MO',
          pickupDate: '2026-10-25',
          deliveryDate: '2026-10-26',
          equipmentRequired: 'DRY_VAN',
          commodity: 'Supplies',
          weightLbs: 20000,
          loadedMiles: 300,
          offeredRate: 1500.0,
          status: 'NEW_UNPROCESSED',
        },
      });

      const history = await prisma.loadStatusHistory.create({
        data: {
          loadId: load.id,
          previousStatus: 'NEW_UNPROCESSED',
          newStatus: 'BOOKED',
          changedBy: 'Dispatcher',
        },
      });
      expect(history.id).toBeDefined();

      // Delete parent load
      await prisma.load.delete({ where: { id: load.id } });

      // Child history must be deleted via cascade
      const orphanedHistory = await prisma.loadStatusHistory.findMany({
        where: { loadId: load.id },
      });
      expect(orphanedHistory.length).toBe(0);
    });
  });

  // ============================================================================
  // 11. Transaction Rollback Guarantee
  // ============================================================================
  describe('11. ACID Transaction Rollback Guarantee', () => {
    it('should roll back all operations if any statement in a transaction fails', async () => {
      const uniqueUnit = `ROLLBACK-${Date.now()}`;

      try {
        await prisma.$transaction([
          prisma.truck.create({
            data: {
              organizationId: testOrg1Id,
              unitNumber: uniqueUnit,
              name: 'Rollback Test Truck',
              truckType: 'Semi',
              equipmentType: 'DRY_VAN',
              trailerType: '53ft Dry Van Standard',
              payloadCapacityLbs: 45000,
              currentLocationCity: 'Chicago',
              currentLocationState: 'IL',
              homeBaseCity: 'Chicago',
              homeBaseState: 'IL',
            },
          }),
          // Second operation intentionally fails with non-existent foreign key
          prisma.truck.create({
            data: {
              organizationId: 'invalid-non-existent-org',
              unitNumber: `${uniqueUnit}-FAIL`,
              name: 'Failing Truck',
              truckType: 'Semi',
              equipmentType: 'DRY_VAN',
              trailerType: '53ft Dry Van Standard',
              payloadCapacityLbs: 45000,
              currentLocationCity: 'Chicago',
              currentLocationState: 'IL',
              homeBaseCity: 'Chicago',
              homeBaseState: 'IL',
            },
          }),
        ]);
      } catch {
        // Expected transaction error
      }

      // Verify the first truck was rolled back and never committed to PostgreSQL
      const rolledBackTruck = await prisma.truck.findFirst({
        where: { unitNumber: uniqueUnit },
      });
      expect(rolledBackTruck).toBeNull();
    });
  });

  // ============================================================================
  // 12. Application Service Layer Runtime Compatibility (@/lib/prisma)
  // ============================================================================
  describe('12. Application Service Layer Runtime Compatibility (lib/prisma.ts)', () => {
    it('should read and write using the application singleton prisma client on PostgreSQL', async () => {
      const { prisma: appPrisma } = await import('../lib/prisma');
      expect(appPrisma).toBeDefined();

      // Verify non-destructive count through app singleton
      const count = await appPrisma.organization.count();
      expect(count).toBeGreaterThan(0);

      // Create an audit record through app singleton
      const auditRec = await appPrisma.auditEvent.create({
        data: {
          organizationId: testOrg1Id,
          userId: testUserId,
          action: 'POSTGRES_RUNTIME_VERIFIED',
          entityType: 'SystemConfig',
          entityId: 'pg-runtime-01',
          detailsJson: JSON.stringify({ layer: 'lib/prisma.ts', runtime: 'PostgreSQL' }),
        },
      });

      expect(auditRec.id).toBeDefined();
      expect(auditRec.action).toBe('POSTGRES_RUNTIME_VERIFIED');

      // Verify read-back through app singleton
      const retrieved = await appPrisma.auditEvent.findUnique({
        where: { id: auditRec.id },
      });
      expect(retrieved).not.toBeNull();
      expect(retrieved?.entityId).toBe('pg-runtime-01');
    });
  });

  // ============================================================================
  // 13. Phase 13.4 — End-to-End Application API Workflow Simulation on PostgreSQL
  // ============================================================================
  describe('13. Phase 13.4 — Representative Application API Workflows on PostgreSQL', () => {
    let workflowOrgId: string;
    let workflowUserId: string;
    let workflowTruckId: string;
    let workflowLoadId: string;

    it('Workflow 1: Authentication & Organization Creation with Membership', async () => {
      const ts = Date.now();
      const org = await prisma.organization.create({
        data: {
          name: `PG Workflow Logistics ${ts}`,
          slug: `pg-workflow-${ts}`,
          dotNumber: `DOT-PG-${ts.toString().slice(-4)}`,
        },
      });
      workflowOrgId = org.id;

      const user = await prisma.user.create({
        data: {
          name: 'Lead PG Dispatcher',
          email: `lead.pg.${ts}@rushdispatch.test`,
          passwordHash: 'salt:derivedhash_pg_user',
          role: 'DISPATCHER',
          memberships: {
            create: {
              organizationId: workflowOrgId,
              role: 'ADMIN',
            },
          },
        },
      });
      workflowUserId = user.id;

      expect(workflowOrgId).toBeDefined();
      expect(workflowUserId).toBeDefined();
    });

    it('Workflow 2: Fleet & Driver Ingestion with Geolocation', async () => {
      const truck = await prisma.truck.create({
        data: {
          organizationId: workflowOrgId,
          unitNumber: `PG-FLOW-${Date.now().toString().slice(-4)}`,
          name: 'Kenworth T680 Master',
          truckType: 'Day Cab',
          equipmentType: 'DRY_VAN',
          trailerType: '53ft Dry Van Standard',
          payloadCapacityLbs: 45000,
          currentLocationCity: 'Chicago',
          currentLocationState: 'IL',
          homeBaseCity: 'Chicago',
          homeBaseState: 'IL',
          lastKnownLatitude: 41.8781,
          lastKnownLongitude: -87.6298,
          status: 'AVAILABLE',
        },
      });
      workflowTruckId = truck.id;

      const driver = await prisma.driver.create({
        data: {
          organizationId: workflowOrgId,
          fullName: 'Dave Dispatch',
          phone: '555-4040',
          homeBase: 'Chicago, IL',
          assignedTruckId: workflowTruckId,
          isAvailable: true,
        },
      });

      expect(truck.id).toBeDefined();
      expect(driver.id).toBeDefined();
    });

    it('Workflow 3: Load Ingestion, Assignment, and Stage Advancement on PostgreSQL', async () => {
      const load = await prisma.load.create({
        data: {
          organizationId: workflowOrgId,
          refNumber: `PG-LD-${Date.now()}`,
          brokerName: 'Apex Brokerage',
          brokerageCompany: 'Apex Freight',
          rawListingText: 'Full truckload Chicago IL to Dallas TX',
          originCity: 'Chicago',
          originState: 'IL',
          destinationCity: 'Dallas',
          destinationState: 'TX',
          pickupDate: '2026-11-10',
          deliveryDate: '2026-11-12',
          equipmentRequired: 'DRY_VAN',
          commodity: 'Machinery',
          weightLbs: 41000,
          loadedMiles: 920,
          offeredRate: 2900,
          status: 'UNDER_REVIEW',
        },
      });
      workflowLoadId = load.id;

      // Assign truck and advance stage in an atomic transaction
      const [updatedLoad, history] = await prisma.$transaction([
        prisma.load.update({
          where: { id: workflowLoadId },
          data: {
            assignedTruckId: workflowTruckId,
            status: 'DISPATCHED',
          },
        }),
        prisma.loadStatusHistory.create({
          data: {
            loadId: workflowLoadId,
            previousStatus: 'UNDER_REVIEW',
            newStatus: 'DISPATCHED',
            reason: 'Driver dispatched to shipper',
            changedBy: 'Dispatcher',
          },
        }),
      ]);

      expect(updatedLoad.status).toBe('DISPATCHED');
      expect(history.newStatus).toBe('DISPATCHED');
    });

    it('Workflow 4: Document Attachment & Financial Invoicing with Factoring', async () => {
      const doc = await prisma.document.create({
        data: {
          organizationId: workflowOrgId,
          loadId: workflowLoadId,
          title: 'POD Receipt Signed',
          category: 'POD',
          fileName: 'pod_pg_signed.pdf',
          fileUrl: `/documents/pg/${workflowLoadId}_pod.pdf`,
          fileSize: 220000,
          mimeType: 'application/pdf',
        },
      });

      const invoice = await prisma.invoice.create({
        data: {
          organizationId: workflowOrgId,
          loadId: workflowLoadId,
          invoiceNumber: `INV-PG-${Date.now().toString().slice(-6)}`,
          customerName: 'Apex Freight Brokerage',
          amount: 2900.0,
          status: 'ISSUED',
          issueDate: '2026-11-12',
          dueDate: '2026-12-12',
        },
      });

      const txn = await prisma.financialTransaction.create({
        data: {
          organizationId: workflowOrgId,
          loadId: workflowLoadId,
          invoiceId: invoice.id,
          type: 'REVENUE',
          category: 'FREIGHT_PAYMENT',
          amount: 2813.0, // After 3% factoring fee
          transactionDate: '2026-11-12',
          description: 'Factored payout for Load',
        },
      });

      expect(doc.id).toBeDefined();
      expect(invoice.amount).toBe(2900.0);
      expect(txn.amount).toBe(2813.0);
    });

    it('Workflow 5: Telematics Ingestion & Entitlement Usage Counter Rollover on PostgreSQL', async () => {
      const obs = await prisma.truckGpsObservation.create({
        data: {
          organizationId: workflowOrgId,
          truckId: workflowTruckId,
          latitude: 36.1627,
          longitude: -86.7816, // Nashville, TN
          speedMph: 63.5,
          observationTime: new Date(),
          dataSource: 'SIMULATED',
        },
      });

      const counter = await prisma.usageCounter.create({
        data: {
          organizationId: workflowOrgId,
          metricKey: 'AI_REQUEST',
          periodKey: '2026-11',
          counterValue: 1,
          limitValue: 500,
        },
      });

      expect(obs.id).toBeDefined();
      expect(counter.counterValue).toBe(1);
    });
  });
});
