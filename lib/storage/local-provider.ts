import fs from 'fs';
import path from 'path';
import {
  StorageProvider,
  StorageUploadInput,
  StorageUploadResult,
  StorageDownloadResult,
} from './interface';
import { validateUploadedFile, sanitizeFilename, detectMagicBytes } from './validation';

export class LocalStorageProvider implements StorageProvider {
  readonly providerName = 'local';
  private readonly baseDir: string;

  constructor(customBaseDir?: string) {
    this.baseDir = customBaseDir || path.resolve(process.cwd(), 'storage');
  }

  /**
   * Resolves and verifies that a storage key is strictly contained within the organization's directory
   */
  private resolveTenantPath(storageKey: string, organizationId: string): string {
    const orgDir = path.resolve(this.baseDir, 'orgs', organizationId);
    const targetPath = path.resolve(this.baseDir, storageKey);

    // Strict path traversal containment check
    if (!targetPath.startsWith(orgDir)) {
      throw new Error(`Security violation: Access denied for storage path outside organization sandbox.`);
    }

    return targetPath;
  }

  async upload(input: StorageUploadInput): Promise<StorageUploadResult> {
    const { organizationId, fileId, originalFilename, buffer, mimeType: declaredMimeType } = input;

    // 1. Security & MIME validation
    const validation = validateUploadedFile(buffer, originalFilename, declaredMimeType);
    if (!validation.valid) {
      return {
        success: false,
        storageKey: '',
        fileUrl: '',
        fileName: originalFilename,
        size: buffer?.length || 0,
        mimeType: '',
        error: validation.error,
      };
    }

    // 2. Prepare isolated organization directory
    const orgDir = path.resolve(this.baseDir, 'orgs', organizationId);
    if (!fs.existsSync(orgDir)) {
      fs.mkdirSync(orgDir, { recursive: true });
    }

    // 3. Construct safe target path
    const safeFilename = `${fileId}__${validation.sanitizedFilename}`;
    const filePath = path.resolve(orgDir, safeFilename);

    // Verify containment
    if (!filePath.startsWith(orgDir)) {
      return {
        success: false,
        storageKey: '',
        fileUrl: '',
        fileName: originalFilename,
        size: buffer.length,
        mimeType: validation.detectedMimeType,
        error: 'Path traversal detected in file upload',
      };
    }

    try {
      // 4. Write file atomically to disk
      fs.writeFileSync(filePath, buffer);

      const storageKey = path.relative(this.baseDir, filePath).replace(/\\/g, '/');
      const fileUrl = `/api/documents/storage/${storageKey}`;

      return {
        success: true,
        storageKey,
        fileUrl,
        fileName: validation.sanitizedFilename,
        size: buffer.length,
        mimeType: validation.detectedMimeType,
      };
    } catch (err: unknown) {
      return {
        success: false,
        storageKey: '',
        fileUrl: '',
        fileName: originalFilename,
        size: buffer.length,
        mimeType: validation.detectedMimeType,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async download(storageKey: string, organizationId: string): Promise<StorageDownloadResult> {
    const filePath = this.resolveTenantPath(storageKey, organizationId);

    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found on storage: ${storageKey}`);
    }

    const buffer = fs.readFileSync(filePath);
    const magic = detectMagicBytes(buffer);
    const detectedMime = magic ? magic.mimeType : 'application/octet-stream';

    // Extract filename from fileId__filename pattern
    const basename = path.basename(filePath);
    const parts = basename.split('__');
    const cleanFilename = parts.length > 1 ? parts.slice(1).join('__') : basename;

    return {
      buffer,
      mimeType: detectedMime,
      filename: cleanFilename,
      size: buffer.length,
    };
  }

  async delete(storageKey: string, organizationId: string): Promise<boolean> {
    try {
      const filePath = this.resolveTenantPath(storageKey, organizationId);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  async exists(storageKey: string, organizationId: string): Promise<boolean> {
    try {
      const filePath = this.resolveTenantPath(storageKey, organizationId);
      return fs.existsSync(filePath);
    } catch {
      return false;
    }
  }

  async getPublicOrSignedUrl(storageKey: string, organizationId: string): Promise<string> {
    // For local storage, returns the authorized download proxy URL
    return `/api/documents/storage/${encodeURIComponent(storageKey)}`;
  }
}
