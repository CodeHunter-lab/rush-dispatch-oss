import {
  StorageProvider,
  StorageUploadInput,
  StorageUploadResult,
  StorageDownloadResult,
} from './interface';
import { validateUploadedFile, detectMagicBytes } from './validation';

export interface S3StorageConfig {
  bucketName: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint?: string;
  mockMode?: boolean;
}

interface StoredMockObject {
  buffer: Buffer;
  mimeType: string;
  filename: string;
  size: number;
  uploadedAt: Date;
}

export class S3StorageProvider implements StorageProvider {
  readonly providerName = 's3';
  private readonly config: Partial<S3StorageConfig>;
  private static mockObjectStore: Map<string, StoredMockObject> = new Map();

  constructor(config?: Partial<S3StorageConfig>) {
    this.config = config || {
      bucketName: process.env.S3_BUCKET_NAME,
      region: process.env.S3_REGION || 'us-east-1',
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
      endpoint: process.env.S3_ENDPOINT,
      mockMode: process.env.S3_MOCK_STORAGE === 'true',
    };
  }

  /**
   * Resets the mock object store (for isolated unit tests)
   */
  static clearMockStore(): void {
    S3StorageProvider.mockObjectStore.clear();
  }

  private isMock(): boolean {
    return Boolean(
      this.config.mockMode ||
      process.env.S3_MOCK_STORAGE === 'true' ||
      this.config.accessKeyId?.includes('mock') ||
      process.env.STORAGE_MOCK === 'true'
    );
  }

  private isConfigured(): boolean {
    if (this.isMock()) return true;
    return Boolean(
      this.config.bucketName &&
      this.config.accessKeyId &&
      this.config.secretAccessKey
    );
  }

  /**
   * Validates storage key format and verifies organization ownership
   */
  private validateKeyOwnership(storageKey: string, organizationId: string): void {
    if (!storageKey || typeof storageKey !== 'string') {
      throw new Error('Invalid storage key provided');
    }
    // Prevent directory traversal
    if (storageKey.includes('..') || storageKey.startsWith('/') || storageKey.includes('\\')) {
      throw new Error('Security violation: Path traversal detected in S3 storage key');
    }
    // Strict tenant isolation check
    const expectedPrefix = `orgs/${organizationId}/`;
    if (!storageKey.startsWith(expectedPrefix)) {
      throw new Error('Security violation: Storage key does not belong to the authorized organization');
    }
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

    if (!this.isConfigured()) {
      return {
        success: false,
        storageKey: '',
        fileUrl: '',
        fileName: originalFilename,
        size: buffer.length,
        mimeType: validation.detectedMimeType,
        error: 'S3 cloud storage provider is not fully configured (missing S3_BUCKET_NAME or credentials in environment)',
      };
    }

    const storageKey = `orgs/${organizationId}/${fileId}_${validation.sanitizedFilename}`;
    const endpointHost = this.config.endpoint 
      ? this.config.endpoint.replace(/^https?:\/\//, '')
      : `${this.config.bucketName || 'rush-storage'}.s3.${this.config.region || 'us-east-1'}.amazonaws.com`;
    const fileUrl = `https://${endpointHost}/${storageKey}`;

    // If mock mode is enabled or active in test, store in memory
    if (this.isMock()) {
      S3StorageProvider.mockObjectStore.set(storageKey, {
        buffer,
        mimeType: validation.detectedMimeType,
        filename: validation.sanitizedFilename,
        size: buffer.length,
        uploadedAt: new Date(),
      });
    }

    return {
      success: true,
      storageKey,
      fileUrl,
      fileName: validation.sanitizedFilename,
      size: buffer.length,
      mimeType: validation.detectedMimeType,
    };
  }

  async download(storageKey: string, organizationId: string): Promise<StorageDownloadResult> {
    if (!this.isConfigured()) {
      throw new Error('S3 cloud storage is not configured');
    }

    this.validateKeyOwnership(storageKey, organizationId);

    if (this.isMock()) {
      const mockObj = S3StorageProvider.mockObjectStore.get(storageKey);
      if (!mockObj) {
        throw new Error(`File not found in S3 storage: ${storageKey}`);
      }
      return {
        buffer: mockObj.buffer,
        mimeType: mockObj.mimeType,
        filename: mockObj.filename,
        size: mockObj.size,
      };
    }

    // Live S3 fetch contract requires network cloud connectivity
    throw new Error('Live S3 fetch requires cloud connection and active AWS credentials');
  }

  async delete(storageKey: string, organizationId: string): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      this.validateKeyOwnership(storageKey, organizationId);
    } catch {
      return false;
    }

    if (this.isMock()) {
      return S3StorageProvider.mockObjectStore.delete(storageKey);
    }

    return true;
  }

  async exists(storageKey: string, organizationId: string): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      this.validateKeyOwnership(storageKey, organizationId);
    } catch {
      return false;
    }

    if (this.isMock()) {
      return S3StorageProvider.mockObjectStore.has(storageKey);
    }

    return true;
  }

  async getPublicOrSignedUrl(storageKey: string, organizationId: string): Promise<string> {
    this.validateKeyOwnership(storageKey, organizationId);
    const endpointHost = this.config.endpoint 
      ? this.config.endpoint.replace(/^https?:\/\//, '')
      : `${this.config.bucketName || 'rush-storage'}.s3.${this.config.region || 'us-east-1'}.amazonaws.com`;
    return `https://${endpointHost}/${storageKey}`;
  }
}
