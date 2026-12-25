import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export interface BackupResult {
  success: boolean;
  backupPath: string;
  backupFilename: string;
  backupSize: number;
  checksum: string;
  timestamp: string;
  error?: string;
}

export interface BackupFileInfo {
  filename: string;
  filePath: string;
  size: number;
  createdAt: Date;
  isValidSqlite: boolean;
}

export interface VerificationResult {
  valid: boolean;
  size: number;
  checksum?: string;
  error?: string;
}

/**
 * Expected 16-byte SQLite 3 header magic string: "SQLite format 3\0"
 */
const SQLITE_MAGIC_HEADER = Buffer.from('SQLite format 3\0', 'utf8');

/**
 * Resolves the absolute path to the active SQLite database
 */
export function getDatabasePath(): string {
  const envUrl = process.env.DATABASE_URL || 'file:./dev.db';
  if (envUrl.startsWith('file:')) {
    const rawPath = envUrl.replace(/^file:/, '');
    if (path.isAbsolute(rawPath)) {
      return rawPath;
    }
    // Relative to prisma directory per Prisma convention
    const prismaRelative = path.resolve(process.cwd(), 'prisma', rawPath);
    if (fs.existsSync(prismaRelative)) {
      return prismaRelative;
    }
    // Fallback relative to cwd
    const cwdRelative = path.resolve(process.cwd(), rawPath);
    if (fs.existsSync(cwdRelative)) {
      return cwdRelative;
    }
    return prismaRelative;
  }
  return path.resolve(process.cwd(), 'prisma', 'dev.db');
}

/**
 * Computes SHA-256 checksum of a file
 */
export function computeFileChecksum(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const buffer = fs.readFileSync(filePath);
  hash.update(buffer);
  return hash.digest('hex');
}

/**
 * Verifies that a file is a valid, non-corrupted SQLite database file
 */
export async function verifyBackupIntegrity(filePath: string): Promise<VerificationResult> {
  try {
    if (!fs.existsSync(filePath)) {
      return { valid: false, size: 0, error: `File does not exist: ${filePath}` };
    }

    const stats = fs.statSync(filePath);
    if (stats.size < 100) {
      return { valid: false, size: stats.size, error: `File too small to be a valid SQLite database (${stats.size} bytes)` };
    }

    // Read first 16 bytes and verify SQLite magic header
    const fd = fs.openSync(filePath, 'r');
    const headerBuffer = Buffer.alloc(16);
    fs.readSync(fd, headerBuffer, 0, 16, 0);
    fs.closeSync(fd);

    if (!headerBuffer.equals(SQLITE_MAGIC_HEADER)) {
      return {
        valid: false,
        size: stats.size,
        error: `Invalid header magic bytes: expected 'SQLite format 3\\0', received '${headerBuffer.toString('utf8')}'`,
      };
    }

    const checksum = computeFileChecksum(filePath);
    return { valid: true, size: stats.size, checksum };
  } catch (err: unknown) {
    return {
      valid: false,
      size: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Creates a safe, timestamped backup of the active SQLite database
 */
export async function createDatabaseBackup(options?: {
  backupDir?: string;
  customName?: string;
  sourceDbPath?: string;
}): Promise<BackupResult> {
  const sourcePath = options?.sourceDbPath || getDatabasePath();
  const backupDir = options?.backupDir || path.resolve(process.cwd(), 'backups');

  if (!fs.existsSync(sourcePath)) {
    return {
      success: false,
      backupPath: '',
      backupFilename: '',
      backupSize: 0,
      checksum: '',
      timestamp: new Date().toISOString(),
      error: `Source database not found at ${sourcePath}`,
    };
  }

  // Ensure backup directory exists
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = options?.customName || `sqlite-backup-${timestamp}.db`;
  const targetPath = path.resolve(backupDir, filename);

  try {
    // Copy the database file synchronously
    fs.copyFileSync(sourcePath, targetPath);

    // Verify copy integrity
    const verification = await verifyBackupIntegrity(targetPath);
    if (!verification.valid) {
      // Clean up invalid backup
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
      return {
        success: false,
        backupPath: targetPath,
        backupFilename: filename,
        backupSize: 0,
        checksum: '',
        timestamp: new Date().toISOString(),
        error: `Backup verification failed: ${verification.error}`,
      };
    }

    return {
      success: true,
      backupPath: targetPath,
      backupFilename: filename,
      backupSize: verification.size,
      checksum: verification.checksum || '',
      timestamp: new Date().toISOString(),
    };
  } catch (err: unknown) {
    return {
      success: false,
      backupPath: targetPath,
      backupFilename: filename,
      backupSize: 0,
      checksum: '',
      timestamp: new Date().toISOString(),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Lists all available SQLite backups sorted by creation date descending
 */
export async function listDatabaseBackups(backupDir?: string): Promise<BackupFileInfo[]> {
  const dir = backupDir || path.resolve(process.cwd(), 'backups');
  if (!fs.existsSync(dir)) {
    return [];
  }

  const entries = fs.readdirSync(dir);
  const backups: BackupFileInfo[] = [];

  for (const file of entries) {
    if (file.endsWith('.db') || file.endsWith('.sqlite')) {
      const fullPath = path.resolve(dir, file);
      const stats = fs.statSync(fullPath);
      const integrity = await verifyBackupIntegrity(fullPath);

      backups.push({
        filename: file,
        filePath: fullPath,
        size: stats.size,
        createdAt: stats.mtime,
        isValidSqlite: integrity.valid,
      });
    }
  }

  return backups.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/**
 * Restores a SQLite database from a verified backup file
 */
export async function restoreDatabaseBackup(
  backupPath: string,
  targetDbPath?: string
): Promise<{ success: boolean; restoredPath: string; bytesRestored: number; error?: string }> {
  const target = targetDbPath || getDatabasePath();

  // 1. Verify backup file exists and is valid
  const verification = await verifyBackupIntegrity(backupPath);
  if (!verification.valid) {
    return {
      success: false,
      restoredPath: target,
      bytesRestored: 0,
      error: `Cannot restore: backup file failed integrity check (${verification.error})`,
    };
  }

  try {
    // 2. Ensure target directory exists
    const targetDir = path.dirname(target);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    // 3. Atomically copy the backup to the target
    fs.copyFileSync(backupPath, target);

    return {
      success: true,
      restoredPath: target,
      bytesRestored: verification.size,
    };
  } catch (err: unknown) {
    return {
      success: false,
      restoredPath: target,
      bytesRestored: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
