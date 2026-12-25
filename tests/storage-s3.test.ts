import { describe, it, expect, beforeEach } from 'vitest';
import { S3StorageProvider } from '../lib/storage/s3-provider';

describe('Phase 11.4.1 — S3 Cloud Storage & Tenant Isolation Tests', () => {
  let provider: S3StorageProvider;

  beforeEach(() => {
    S3StorageProvider.clearMockStore();
    provider = new S3StorageProvider({
      bucketName: 'rush-dispatch-staging-test',
      region: 'us-east-1',
      accessKeyId: 'mock_access_key',
      secretAccessKey: 'mock_secret_key',
      mockMode: true,
    });
  });

  it('should upload a valid PDF document with tenant-scoped key', async () => {
    // Valid PDF header
    const pdfBuffer = Buffer.from('%PDF-1.4\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    const result = await provider.upload({
      organizationId: 'org-carrier-alpha',
      fileId: 'doc-101',
      originalFilename: 'Rate_Confirmation.pdf',
      buffer: pdfBuffer,
    });

    expect(result.success).toBe(true);
    expect(result.storageKey).toMatch(/^orgs\/org-carrier-alpha\/doc-101_Rate_Confirmation\.pdf$/);
    expect(result.mimeType).toBe('application/pdf');
    expect(result.fileName).toBe('Rate_Confirmation.pdf');
  });

  it('should sanitize dangerous filenames containing path traversal sequences', async () => {
    const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const result = await provider.upload({
      organizationId: 'org-carrier-alpha',
      fileId: 'doc-102',
      originalFilename: '../../etc/passwd.png',
      buffer: pngBuffer,
    });

    expect(result.success).toBe(true);
    expect(result.storageKey).not.toContain('..');
    expect(result.storageKey.startsWith('orgs/org-carrier-alpha/')).toBe(true);
  });

  it('should reject prohibited executable file extensions', async () => {
    const exeBuffer = Buffer.from('MZ\x90\x00\x03\x00\x00\x00');
    const result = await provider.upload({
      organizationId: 'org-carrier-alpha',
      fileId: 'doc-103',
      originalFilename: 'malware.exe',
      buffer: exeBuffer,
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('Executable or script file type is strictly prohibited');
  });

  it('should reject files exceeding the 15MB size limit', async () => {
    // 16 MB buffer
    const largeBuffer = Buffer.alloc(16 * 1024 * 1024);
    const result = await provider.upload({
      organizationId: 'org-carrier-alpha',
      fileId: 'doc-104',
      originalFilename: 'large_file.pdf',
      buffer: largeBuffer,
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('exceeds maximum allowed limit of 15 MB');
  });

  it('should enforce strict tenant isolation on download (prevent cross-tenant access)', async () => {
    const pdfBuffer = Buffer.from('%PDF-1.4\nTest content for tenant alpha');
    const uploadResult = await provider.upload({
      organizationId: 'org-carrier-alpha',
      fileId: 'doc-201',
      originalFilename: 'alpha_invoice.pdf',
      buffer: pdfBuffer,
    });

    expect(uploadResult.success).toBe(true);

    // Tenant Alpha can download
    const downloadAlpha = await provider.download(uploadResult.storageKey, 'org-carrier-alpha');
    expect(downloadAlpha.buffer.toString()).toBe(pdfBuffer.toString());

    // Tenant Beta MUST be blocked with a Security violation
    await expect(
      provider.download(uploadResult.storageKey, 'org-carrier-beta')
    ).rejects.toThrow(/Security violation: Storage key does not belong to the authorized organization/);
  });

  it('should prevent path traversal on download keys', async () => {
    await expect(
      provider.download('../../../etc/passwd', 'org-carrier-alpha')
    ).rejects.toThrow(/Security violation: Path traversal detected/);
  });

  it('should delete object and report correct exists status', async () => {
    const pdfBuffer = Buffer.from('%PDF-1.4\nTest content');
    const uploadResult = await provider.upload({
      organizationId: 'org-carrier-alpha',
      fileId: 'doc-301',
      originalFilename: 'doc_to_delete.pdf',
      buffer: pdfBuffer,
    });

    const existsBefore = await provider.exists(uploadResult.storageKey, 'org-carrier-alpha');
    expect(existsBefore).toBe(true);

    // Cross-tenant delete should fail
    const crossDelete = await provider.delete(uploadResult.storageKey, 'org-carrier-beta');
    expect(crossDelete).toBe(false);

    // Authorized delete
    const deleted = await provider.delete(uploadResult.storageKey, 'org-carrier-alpha');
    expect(deleted).toBe(true);

    const existsAfter = await provider.exists(uploadResult.storageKey, 'org-carrier-alpha');
    expect(existsAfter).toBe(false);
  });
});
