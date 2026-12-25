import { StorageProvider } from './interface';
import { LocalStorageProvider } from './local-provider';
import { S3StorageProvider } from './s3-provider';

export * from './interface';
export * from './validation';
export * from './local-provider';
export * from './s3-provider';

let storageInstance: StorageProvider | null = null;

/**
 * Returns the configured storage provider instance (local disk or S3)
 */
export function getStorageProvider(): StorageProvider {
  if (storageInstance) {
    return storageInstance;
  }

  const providerType = process.env.STORAGE_PROVIDER?.toLowerCase();

  if (providerType === 's3') {
    storageInstance = new S3StorageProvider();
  } else {
    storageInstance = new LocalStorageProvider();
  }

  return storageInstance;
}

/**
 * Reset instance (useful for testing)
 */
export function setStorageProviderForTest(provider: StorageProvider | null) {
  storageInstance = provider;
}
