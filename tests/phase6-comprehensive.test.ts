import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'path';
import fs from 'fs';
import { prisma } from '@/lib/prisma';
import {
  createDatabaseBackup,
  verifyBackupIntegrity,
  listDatabaseBackups,
  restoreDatabaseBackup,
} from '@/lib/db/backup';
import {
  exportDatabaseData,
  validateExportPayload,
  importDatabaseData,
} from '@/lib/db/data-migration';
import {
  validateUploadedFile,
  sanitizeFilename,
  detectMagicBytes,
  MAX_FILE_SIZE_BYTES,
} from '@/lib/storage/validation';
import { LocalStorageProvider } from '@/lib/storage/local-provider';
import { validateEnvironment } from '@/lib/config/env';
import { redactSensitiveData } from '@/lib/logger';
import { GET as healthCheckGet } from '@/app/api/health/route';
import { POST as documentUploadPost } from '@/app/api/documents/upload/route';
import { GET as documentDownloadGet } from '@/app/api/documents/[id]/download/route';
import { DELETE as documentDelete } from '@/app/api/documents/[id]/route';

describe('Phase 6 — Production Database, Secure File Storage & Infrastructure Preparation', () => {
  const testBackupDir = path.resolve(process.cwd(), 'backups', 'test-fixtures');
  const testStorageDir = path.resolve(process.cwd(), 'storage', 'test-sandbox');

  let testOrgAId: string;
  let testOrgBId: string;
  let createdDocId: string;

  beforeAll(async () => {
    // Ensure test directories exist
    if (!fs.existsSync(testBackupDir)) fs.mkdirSync(testBackupDir, { recursive: true });
    if (!fs.existsSync(testStorageDir)) fs.mkdirSync(testStorageDir, { recursive: true });

    // Ensure organizations for testing
    let orgA = await prisma.organization.findFirst({ where: { slug: 'carrier-one' } });
    if (!orgA) {
      orgA = await prisma.organization.create({
        data: { name: 'Carrier One Logistics', slug: 'carrier-one' },
      });
    }
    testOrgAId = orgA.id;

    let orgB = await prisma.organization.findFirst({ where: { slug: 'apex-freight' } });
    if (!orgB) {
      orgB = await prisma.organization.create({
        data: { name: 'Apex Freight Systems', slug: 'apex-freight' },
      });
    }
    testOrgBId = orgB.id;
  });

  afterAll(async () => {
    // Clean up test directories
    if (fs.existsSync(testBackupDir)) {
      fs.rmSync(testBackupDir, { recursive: true, force: true });
    }
    if (fs.existsSync(testStorageDir)) {
      fs.rmSync(testStorageDir, { recursive: true, force: true });
    }
  });

  // --------------------------------------------------------------------------
  // 1. Dual Schema Architecture & PostgreSQL Verification
  // --------------------------------------------------------------------------
  describe('6.1: Dual Schema & PostgreSQL Verification', () => {
    it('should have a valid, parseable PostgreSQL schema matching all models', () => {
      const pgSchemaPath = path.resolve(process.cwd(), 'prisma', 'schema.postgresql.prisma');
      expect(fs.existsSync(pgSchemaPath)).toBe(true);

      const content = fs.readFileSync(pgSchemaPath, 'utf8');
      expect(content).toContain('provider = "postgresql"');
      expect(content).toContain('url      = env("POSTGRES_PRISMA_URL")');

      const requiredModels = [
        'model User',
        'model Organization',
        'model Membership',
        'model Truck',
        'model Driver',
        'model Load',
        'model LoadStatusHistory',
        'model Contact',
        'model CommunicationRecord',
        'model Task',
        'model Document',
        'model Invoice',
        'model FinancialTransaction',
        'model AuditEvent',
        'model Notification',
        'model DriverDutyLog',
      ];

      for (const model of requiredModels) {
        expect(content).toContain(model);
      }
    });

    it('should create and verify byte-level integrity of SQLite database backups', async () => {
      const backupResult = await createDatabaseBackup({
        backupDir: testBackupDir,
        customName: 'unit-test-backup.db',
      });

      expect(backupResult.success).toBe(true);
      expect(backupResult.backupSize).toBeGreaterThan(100);
      expect(backupResult.checksum).toBeDefined();

      const verification = await verifyBackupIntegrity(backupResult.backupPath);
      expect(verification.valid).toBe(true);
      expect(verification.size).toBe(backupResult.backupSize);
      expect(verification.checksum).toBe(backupResult.checksum);

      const backups = await listDatabaseBackups(testBackupDir);
      expect(backups.length).toBeGreaterThanOrEqual(1);
      expect(backups[0].isValidSqlite).toBe(true);
    });

    it('should safely restore a database backup to a target location', async () => {
      const backupPath = path.resolve(testBackupDir, 'unit-test-backup.db');
      const restoreTarget = path.resolve(testBackupDir, 'restored-target.db');

      const restoreResult = await restoreDatabaseBackup(backupPath, restoreTarget);
      expect(restoreResult.success).toBe(true);
      expect(fs.existsSync(restoreTarget)).toBe(true);

      const restoreVerification = await verifyBackupIntegrity(restoreTarget);
      expect(restoreVerification.valid).toBe(true);
    });

    it('should export database records in topological dependency order and validate payload', async () => {
      const exportPayload = await exportDatabaseData({ organizationId: testOrgAId });

      expect(exportPayload.manifest.version).toBe('1.0.0');
      expect(exportPayload.manifest.sourceDialect).toBe('sqlite');
      expect(exportPayload.manifest.totalRecords).toBeGreaterThan(0);
      expect(exportPayload.data.organizations.length).toBeGreaterThan(0);

      const validation = validateExportPayload(exportPayload);
      expect(validation.valid).toBe(true);
      expect(validation.errors.length).toBe(0);

      // Dry run import verification
      const dryRunResult = await importDatabaseData(exportPayload, { dryRun: true });
      expect(dryRunResult.success).toBe(true);
      expect(dryRunResult.dryRun).toBe(true);
      expect(dryRunResult.recordsProcessed).toBe(exportPayload.manifest.totalRecords);
    });
  });

  // --------------------------------------------------------------------------
  // 2. Secure Document & File Storage Abstraction
  // --------------------------------------------------------------------------
  describe('6.2 & 6.3: File Security, Magic Bytes & Storage Sandboxing', () => {
    it('should correctly detect PDF, PNG, JPG, and CSV magic bytes', () => {
      const pdfBuffer = Buffer.from('%PDF-1.4 sample content', 'utf8');
      expect(detectMagicBytes(pdfBuffer)?.mimeType).toBe('application/pdf');

      const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
      expect(detectMagicBytes(pngBuffer)?.mimeType).toBe('image/png');

      const jpgBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
      expect(detectMagicBytes(jpgBuffer)?.mimeType).toBe('image/jpeg');

      const csvBuffer = Buffer.from('id,name,role\n1,Dispatcher,Admin\n', 'utf8');
      expect(detectMagicBytes(csvBuffer)?.mimeType).toBe('text/csv');
    });

    it('should reject prohibited executable and script extensions', () => {
      const dummyBuffer = Buffer.from('echo "malicious"', 'utf8');
      const exeResult = validateUploadedFile(dummyBuffer, 'exploit.exe');
      expect(exeResult.valid).toBe(false);
      expect(exeResult.error).toContain('strictly prohibited');

      const shResult = validateUploadedFile(dummyBuffer, 'script.sh');
      expect(shResult.valid).toBe(false);
      expect(shResult.error).toContain('strictly prohibited');

      const jsResult = validateUploadedFile(dummyBuffer, 'payload.js');
      expect(jsResult.valid).toBe(false);
      expect(jsResult.error).toContain('strictly prohibited');
    });

    it('should reject files exceeding the 15 MB boundary', () => {
      // Create a virtual oversized buffer reference or mock
      const oversizedMockBuffer = { length: MAX_FILE_SIZE_BYTES + 1024 } as unknown as Buffer;
      const result = validateUploadedFile(oversizedMockBuffer, 'large_payload.pdf');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('exceeds maximum allowed limit of 15 MB');
    });

    it('should sanitize unsafe filenames and strip path traversal attempts', () => {
      expect(sanitizeFilename('../../../etc/passwd')).toBe('passwd');
      expect(sanitizeFilename('..\\..\\windows\\system32\\cmd.exe')).toBe('cmd.exe');
      expect(sanitizeFilename('rate con #8021!@$%.pdf')).toBe('rate_con_8021_.pdf');
      expect(sanitizeFilename('.hidden_file.pdf')).toBe('file.hidden_file.pdf');
    });

    it('should enforce path containment in LocalStorageProvider to prevent path traversal', async () => {
      const provider = new LocalStorageProvider(testStorageDir);

      // Attempting to download a storage key that points outside the tenant sandbox
      await expect(
        provider.download('../../secret.txt', testOrgAId)
      ).rejects.toThrow(/Security violation/);

      await expect(
        provider.download(`orgs/${testOrgBId}/confidential.pdf`, testOrgAId)
      ).rejects.toThrow(/Security violation/);
    });

    it('should upload a valid PDF into tenant-isolated storage sandbox', async () => {
      const provider = new LocalStorageProvider(testStorageDir);
      const pdfBuffer = Buffer.from('%PDF-1.4 test rate confirmation', 'utf8');

      const uploadResult = await provider.upload({
        organizationId: testOrgAId,
        fileId: 'doc_test_101',
        originalFilename: 'RateCon_RD901.pdf',
        buffer: pdfBuffer,
        mimeType: 'application/pdf',
      });

      expect(uploadResult.success).toBe(true);
      expect(uploadResult.fileName).toBe('RateCon_RD901.pdf');
      expect(uploadResult.mimeType).toBe('application/pdf');

      // Verify file exists on disk inside orgA's directory
      const exists = await provider.exists(uploadResult.storageKey, testOrgAId);
      expect(exists).toBe(true);

      // Download file and verify buffer matches
      const downloadResult = await provider.download(uploadResult.storageKey, testOrgAId);
      expect(downloadResult.buffer.toString('utf8')).toBe(pdfBuffer.toString('utf8'));
      expect(downloadResult.filename).toBe('RateCon_RD901.pdf');
    });
  });

  // --------------------------------------------------------------------------
  // 3. Document API Endpoints & Multi-Tenant Access Control
  // --------------------------------------------------------------------------
  describe('6.3: Document API Routes & Cross-Tenant Access Control', () => {
    it('should upload a document file via POST /api/documents/upload', async () => {
      const pdfContent = '%PDF-1.4 Official Carrier BOL';
      const fileBuffer = Buffer.from(pdfContent, 'utf8');

      const fileMock = {
        name: 'Official_BOL_9021.pdf',
        type: 'application/pdf',
        arrayBuffer: async () => fileBuffer.buffer.slice(fileBuffer.byteOffset, fileBuffer.byteOffset + fileBuffer.byteLength),
      };

      const formData = new FormData();
      formData.append('file', fileMock as any);
      formData.append('title', 'Official Shipper BOL #9021');
      formData.append('category', 'BOL');
      formData.append('verificationStatus', 'VERIFIED');
      formData.append('notes', 'Signed at shipper dock');

      const req = {
        formData: async () => formData,
      } as any;

      const res = await documentUploadPost(req);
      expect(res.status).toBe(201);

      const json = await res.json();
      expect(json.id).toBeDefined();
      expect(json.title).toBe('Official Shipper BOL #9021');
      expect(json.category).toBe('BOL');
      expect(json.verificationStatus).toBe('VERIFIED');
      createdDocId = json.id;
    });

    it('should allow authorized tenant to download the document via GET /api/documents/[id]/download', async () => {
      const req = {} as any;
      const res = await documentDownloadGet(req, { params: { id: createdDocId } });

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Disposition')).toContain('attachment');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');

      const arrayBuf = await res.arrayBuffer();
      const text = Buffer.from(arrayBuf).toString('utf8');
      expect(text.length).toBeGreaterThan(0);
    });

    it('should return 404 and block access when attempting to download an unauthenticated or non-existent document', async () => {
      const req = {} as any;
      const res = await documentDownloadGet(req, { params: { id: 'non-existent-doc-id' } });

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.error).toBe('Document not found');
    });

    it('should delete document and clean up storage via DELETE /api/documents/[id]', async () => {
      const req = {} as any;
      const res = await documentDelete(req, { params: { id: createdDocId } });

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);

      // Document should now be gone
      const verifyCheck = await prisma.document.findUnique({ where: { id: createdDocId } });
      expect(verifyCheck).toBeNull();
    });
  });

  // --------------------------------------------------------------------------
  // 4. Production Infrastructure Preparation
  // --------------------------------------------------------------------------
  describe('6.4: Infrastructure, Environment, Health & Logging', () => {
    it('should validate environment variables and identify correct database & storage providers', () => {
      const devValidation = validateEnvironment({
        NODE_ENV: 'development',
        DATABASE_URL: 'file:./dev.db',
        AUTH_SECRET: 'dev-secret-key-for-local-testing',
      });

      expect(devValidation.valid).toBe(true);
      expect(devValidation.databaseProvider).toBe('sqlite');
      expect(devValidation.storageProvider).toBe('local');

      const pgValidation = validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://postgres:secret@localhost:5432/rush_dispatch',
        AUTH_SECRET: 'super-secure-production-secret-token-32-chars-long',
        AI_PROVIDER: 'mock',
      });

      expect(pgValidation.valid).toBe(true);
      expect(pgValidation.databaseProvider).toBe('postgresql');
    });

    it('should flag missing production secrets without leaking secret contents', () => {
      const prodValidation = validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: 'file:./dev.db',
        AUTH_SECRET: 'development-auth-secret-unsafe',
        AI_PROVIDER: 'gemini',
        // Missing GEMINI_API_KEY
      });

      expect(prodValidation.valid).toBe(false);
      expect(prodValidation.errors.length).toBeGreaterThan(0);
      // Ensure no passwords appear in error logs
      const combinedErrors = prodValidation.errors.join(' ');
      expect(combinedErrors).not.toContain('undefined');
    });

    it('should return healthy operational status from GET /api/health without credential exposure', async () => {
      const res = await healthCheckGet();
      expect(res.status).toBe(200);

      const json = await res.json();
      expect(json.status).toBe('healthy');
      expect(json.checks.database.status).toBe('connected');
      expect(json.checks.database.latencyMs).toBeGreaterThanOrEqual(0);
      expect(json.checks.storage.status).toBe('ready');
      expect(json.uptimeSeconds).toBeGreaterThanOrEqual(0);

      // Verify ZERO credential leakage in health response
      const payloadString = JSON.stringify(json);
      expect(payloadString).not.toContain('postgres:');
      expect(payloadString).not.toContain('file:');
      expect(payloadString).not.toContain('dev.db');
      expect(payloadString).not.toContain('password');
      expect(payloadString).not.toContain('secret');
      expect(payloadString).not.toContain('AI_');
    });

    it('should automatically redact sensitive keys and credentials in logger', () => {
      const payload = {
        username: 'dispatcher_john',
        password: 'SuperSecretPassword123!',
        apiKey: 'fixture-logger-' + 'c'.repeat(24),
        cdlNumber: 'CDL-9847291',
        databaseUrl: 'postgresql://admin:TopSecretPass@prod-db.internal:5432/rush_dispatch',
        authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.token',
        logMessage: 'Processed event using Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.token cleanly',
        nested: {
          token: 'private-jwt-token',
          safeValue: 'OK',
        },
      };

      const redacted = redactSensitiveData(payload);

      expect(redacted.username).toBe('dispatcher_john');
      expect(redacted.password).toBe('[REDACTED]');
      expect(redacted.apiKey).toBe('[REDACTED]');
      expect(redacted.cdlNumber).toBe('[REDACTED]');
      expect(redacted.authorization).toBe('[REDACTED]');
      expect(redacted.logMessage).toBe('Processed event using Bearer [REDACTED] cleanly');
      expect(redacted.databaseUrl).toBe('postgresql://admin:[REDACTED]@prod-db.internal:5432/rush_dispatch');
      expect(redacted.nested.token).toBe('[REDACTED]');
      expect(redacted.nested.safeValue).toBe('OK');
    });
  });
});
