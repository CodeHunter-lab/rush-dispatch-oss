export interface StorageUploadInput {
  organizationId: string;
  fileId: string;
  originalFilename: string;
  buffer: Buffer;
  mimeType?: string;
}

export interface StorageUploadResult {
  success: boolean;
  storageKey: string;
  fileUrl: string;
  fileName: string;
  size: number;
  mimeType: string;
  error?: string;
}

export interface StorageDownloadResult {
  buffer: Buffer;
  mimeType: string;
  filename: string;
  size: number;
}

export interface StorageProvider {
  readonly providerName: string;
  upload(input: StorageUploadInput): Promise<StorageUploadResult>;
  download(storageKey: string, organizationId: string): Promise<StorageDownloadResult>;
  delete(storageKey: string, organizationId: string): Promise<boolean>;
  exists(storageKey: string, organizationId: string): Promise<boolean>;
  getPublicOrSignedUrl?(storageKey: string, organizationId: string): Promise<string>;
}
