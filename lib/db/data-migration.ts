import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import type { PrismaClient } from '@prisma/client';

export interface DatabaseExportManifest {
  version: string;
  sourceDialect: 'sqlite' | 'postgresql';
  exportedAt: string;
  totalRecords: number;
  tableCounts: Record<string, number>;
  payloadChecksum: string;
}

export interface DatabaseExportData {
  organizations: any[];
  users: any[];
  memberships: any[];
  trucks: any[];
  drivers: any[];
  loads: any[];
  loadStatusHistories: any[];
  contacts: any[];
  communicationRecords: any[];
  tasks: any[];
  documents: any[];
  invoices: any[];
  financialTransactions: any[];
  auditEvents: any[];
  notifications: any[];
  driverDutyLogs: any[];
}

export interface DatabaseExportPayload {
  manifest: DatabaseExportManifest;
  data: DatabaseExportData;
}

export interface ImportResult {
  success: boolean;
  dryRun: boolean;
  recordsProcessed: number;
  tableResults: Record<string, number>;
  errors: string[];
}

/**
 * Validates export data structure and checks foreign key referential integrity
 */
export function validateExportPayload(payload: any): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['Export payload must be an object'] };
  }

  if (!payload.manifest || !payload.data) {
    return { valid: false, errors: ['Export payload missing manifest or data section'] };
  }

  const { manifest, data } = payload;
  const expectedTables = [
    'organizations',
    'users',
    'memberships',
    'trucks',
    'drivers',
    'loads',
    'loadStatusHistories',
    'contacts',
    'communicationRecords',
    'tasks',
    'documents',
    'invoices',
    'financialTransactions',
    'auditEvents',
    'notifications',
    'driverDutyLogs',
  ];

  for (const table of expectedTables) {
    if (!Array.isArray(data[table])) {
      errors.push(`Data table '${table}' must be an array`);
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  // Referential integrity checks
  const orgIds = new Set((data.organizations || []).map((o: any) => o.id));
  const userIds = new Set((data.users || []).map((u: any) => u.id));
  const truckIds = new Set((data.trucks || []).map((t: any) => t.id));
  const driverIds = new Set((data.drivers || []).map((d: any) => d.id));
  const loadIds = new Set((data.loads || []).map((l: any) => l.id));

  // Check memberships
  for (const m of data.memberships || []) {
    if (!userIds.has(m.userId)) {
      errors.push(`Membership ${m.id} references non-existent userId ${m.userId}`);
    }
    if (!orgIds.has(m.organizationId)) {
      errors.push(`Membership ${m.id} references non-existent organizationId ${m.organizationId}`);
    }
  }

  // Check trucks
  for (const t of data.trucks || []) {
    if (!orgIds.has(t.organizationId)) {
      errors.push(`Truck ${t.id} references non-existent organizationId ${t.organizationId}`);
    }
  }

  // Check drivers
  for (const d of data.drivers || []) {
    if (!orgIds.has(d.organizationId)) {
      errors.push(`Driver ${d.id} references non-existent organizationId ${d.organizationId}`);
    }
  }

  // Check loads
  for (const l of data.loads || []) {
    if (!orgIds.has(l.organizationId)) {
      errors.push(`Load ${l.id} references non-existent organizationId ${l.organizationId}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Exports all database records in topological foreign key dependency order
 */
export async function exportDatabaseData(options?: {
  client?: PrismaClient;
  organizationId?: string;
}): Promise<DatabaseExportPayload> {
  const db = options?.client || prisma;
  const orgFilter = options?.organizationId ? { organizationId: options.organizationId } : {};

  // 1. Root entities
  const organizations = options?.organizationId
    ? await db.organization.findMany({ where: { id: options.organizationId } })
    : await db.organization.findMany();

  const users = await db.user.findMany();

  // 2. Organization junction & primary entities
  const memberships = await db.membership.findMany({
    where: options?.organizationId ? { organizationId: options.organizationId } : undefined,
  });

  const trucks = await db.truck.findMany({ where: orgFilter });
  const drivers = await db.driver.findMany({ where: orgFilter });

  // 3. Operational loads
  const loads = await db.load.findMany({ where: orgFilter });
  const loadIds = loads.map((l) => l.id);

  const loadStatusHistories = await db.loadStatusHistory.findMany({
    where: loadIds.length > 0 ? { loadId: { in: loadIds } } : undefined,
  });

  // 4. Secondary entities & relations
  const contacts = await db.contact.findMany({ where: orgFilter });
  const communicationRecords = await db.communicationRecord.findMany({ where: orgFilter });
  const tasks = await db.task.findMany({ where: orgFilter });
  const documents = await db.document.findMany({ where: orgFilter });
  const invoices = await db.invoice.findMany({ where: orgFilter });
  const financialTransactions = await db.financialTransaction.findMany({ where: orgFilter });
  const auditEvents = await db.auditEvent.findMany({ where: orgFilter });
  const notifications = await db.notification.findMany({ where: orgFilter });
  const driverDutyLogs = await db.driverDutyLog.findMany({ where: orgFilter });

  const tableCounts: Record<string, number> = {
    organizations: organizations.length,
    users: users.length,
    memberships: memberships.length,
    trucks: trucks.length,
    drivers: drivers.length,
    loads: loads.length,
    loadStatusHistories: loadStatusHistories.length,
    contacts: contacts.length,
    communicationRecords: communicationRecords.length,
    tasks: tasks.length,
    documents: documents.length,
    invoices: invoices.length,
    financialTransactions: financialTransactions.length,
    auditEvents: auditEvents.length,
    notifications: notifications.length,
    driverDutyLogs: driverDutyLogs.length,
  };

  const totalRecords = Object.values(tableCounts).reduce((sum, count) => sum + count, 0);

  const data: DatabaseExportData = {
    organizations,
    users,
    memberships,
    trucks,
    drivers,
    loads,
    loadStatusHistories,
    contacts,
    communicationRecords,
    tasks,
    documents,
    invoices,
    financialTransactions,
    auditEvents,
    notifications,
    driverDutyLogs,
  };

  const serializedData = JSON.stringify(data);
  const payloadChecksum = crypto.createHash('sha256').update(serializedData).digest('hex');

  const manifest: DatabaseExportManifest = {
    version: '1.0.0',
    sourceDialect: 'sqlite',
    exportedAt: new Date().toISOString(),
    totalRecords,
    tableCounts,
    payloadChecksum,
  };

  return { manifest, data };
}

/**
 * Saves export payload to disk in JSON format
 */
export async function saveExportToFile(
  payload: DatabaseExportPayload,
  outputPath?: string
): Promise<{ filePath: string; bytesWritten: number }> {
  const dir = path.resolve(process.cwd(), 'backups');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const targetPath = outputPath || path.resolve(dir, `database-export-${timestamp}.json`);

  const jsonContent = JSON.stringify(payload, null, 2);
  fs.writeFileSync(targetPath, jsonContent, 'utf8');

  return {
    filePath: targetPath,
    bytesWritten: Buffer.byteLength(jsonContent, 'utf8'),
  };
}

/**
 * Imports exported records into a target Prisma Client instance (SQLite or PostgreSQL)
 * Supports dry-run validation to test consistency without writes.
 */
export async function importDatabaseData(
  payload: DatabaseExportPayload,
  options?: {
    client?: PrismaClient;
    dryRun?: boolean;
    skipExisting?: boolean;
  }
): Promise<ImportResult> {
  const isDryRun = options?.dryRun ?? false;
  const validation = validateExportPayload(payload);

  if (!validation.valid) {
    return {
      success: false,
      dryRun: isDryRun,
      recordsProcessed: 0,
      tableResults: {},
      errors: validation.errors,
    };
  }

  if (isDryRun) {
    const tableResults: Record<string, number> = {};
    for (const [key, val] of Object.entries(payload.data)) {
      tableResults[key] = Array.isArray(val) ? val.length : 0;
    }
    return {
      success: true,
      dryRun: true,
      recordsProcessed: payload.manifest.totalRecords,
      tableResults,
      errors: [],
    };
  }

  const db = options?.client || prisma;
  const tableResults: Record<string, number> = {};
  const errors: string[] = [];
  let recordsProcessed = 0;

  try {
    // Import in topological dependency order
    // 1. Organizations
    for (const org of payload.data.organizations) {
      await db.organization.upsert({
        where: { id: org.id },
        update: {},
        create: org,
      });
      recordsProcessed++;
    }
    tableResults.organizations = payload.data.organizations.length;

    // 2. Users
    for (const user of payload.data.users) {
      await db.user.upsert({
        where: { id: user.id },
        update: {},
        create: user,
      });
      recordsProcessed++;
    }
    tableResults.users = payload.data.users.length;

    // 3. Memberships
    for (const m of payload.data.memberships) {
      await db.membership.upsert({
        where: { userId_organizationId: { userId: m.userId, organizationId: m.organizationId } },
        update: {},
        create: m,
      });
      recordsProcessed++;
    }
    tableResults.memberships = payload.data.memberships.length;

    // 4. Trucks
    for (const truck of payload.data.trucks) {
      await db.truck.upsert({
        where: { id: truck.id },
        update: {},
        create: truck,
      });
      recordsProcessed++;
    }
    tableResults.trucks = payload.data.trucks.length;

    // 5. Drivers
    for (const driver of payload.data.drivers) {
      await db.driver.upsert({
        where: { id: driver.id },
        update: {},
        create: driver,
      });
      recordsProcessed++;
    }
    tableResults.drivers = payload.data.drivers.length;

    // 6. Loads
    for (const load of payload.data.loads) {
      await db.load.upsert({
        where: { id: load.id },
        update: {},
        create: load,
      });
      recordsProcessed++;
    }
    tableResults.loads = payload.data.loads.length;

    return {
      success: true,
      dryRun: false,
      recordsProcessed,
      tableResults,
      errors: [],
    };
  } catch (err: unknown) {
    errors.push(err instanceof Error ? err.message : String(err));
    return {
      success: false,
      dryRun: false,
      recordsProcessed,
      tableResults,
      errors,
    };
  }
}
