import path from 'path';

export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

export const BLOCKED_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.php',
  '.phtml',
  '.js',
  '.mjs',
  '.cjs',
  '.vbs',
  '.ps1',
  '.scr',
  '.com',
  '.pif',
  '.jar',
  '.war',
  '.dll',
  '.so',
  '.bin',
  '.msi',
]);

export interface FileValidationResult {
  valid: boolean;
  sanitizedFilename: string;
  detectedMimeType: string;
  error?: string;
}

/**
 * Sanitizes untrusted filenames to prevent directory traversal and filesystem attacks
 */
export function sanitizeFilename(filename: string): string {
  if (!filename || typeof filename !== 'string') {
    return `doc_${Date.now()}`;
  }

  // Strip path traversal sequences and null bytes across both POSIX and Windows separators
  const normalized = filename.replace(/\\/g, '/').replace(/\0/g, '');
  let safe = path.basename(normalized);

  // Strip non-alphanumeric chars except dots, dashes, underscores
  safe = safe.replace(/[^a-zA-Z0-9._-]/g, '_');

  // Collapse multiple underscores or dots
  safe = safe.replace(/_{2,}/g, '_').replace(/\.{2,}/g, '.');

  // Prevent hidden file names starting with a dot
  if (safe.startsWith('.')) {
    safe = `file${safe}`;
  }

  return safe || `doc_${Date.now()}`;
}

/**
 * Inspects buffer magic bytes (file signature) to detect authentic MIME type
 */
export function detectMagicBytes(buffer: Buffer): { mimeType: string; extension: string } | null {
  if (!buffer || buffer.length < 4) {
    return null;
  }

  // PDF: %PDF- (0x25 0x50 0x44 0x46 0x2D)
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { mimeType: 'application/pdf', extension: '.pdf' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: '.png' };
  }

  // JPEG / JPG: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: '.jpg' };
  }

  // TIFF (little endian: 49 49 2A 00, big endian: 4D 4D 00 2A)
  if (
    buffer.length >= 4 &&
    ((buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a && buffer[3] === 0x00) ||
      (buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[2] === 0x00 && buffer[3] === 0x2a))
  ) {
    return { mimeType: 'image/tiff', extension: '.tiff' };
  }

  // Check if it is valid plain text or JSON/CSV (ASCII/UTF-8 printable)
  let isPrintableText = true;
  const sampleLength = Math.min(buffer.length, 512);
  for (let i = 0; i < sampleLength; i++) {
    const byte = buffer[i];
    // Printable ASCII (32-126), tab (9), newline (10), CR (13), or UTF-8 multibyte (>127)
    if (byte < 9 || (byte > 13 && byte < 32)) {
      isPrintableText = false;
      break;
    }
  }

  if (isPrintableText) {
    const textSample = buffer.slice(0, sampleLength).toString('utf8').trim();
    if (textSample.startsWith('{') || textSample.startsWith('[')) {
      return { mimeType: 'application/json', extension: '.json' };
    }
    if (textSample.includes(',') && textSample.includes('\n')) {
      return { mimeType: 'text/csv', extension: '.csv' };
    }
    return { mimeType: 'text/plain', extension: '.txt' };
  }

  return null;
}

/**
 * Validates uploaded file buffer and filename against security policies
 */
export function validateUploadedFile(
  buffer: Buffer,
  originalFilename: string,
  declaredMimeType?: string
): FileValidationResult {
  // 1. Check size limit
  if (!buffer || buffer.length === 0) {
    return {
      valid: false,
      sanitizedFilename: '',
      detectedMimeType: '',
      error: 'File is empty (0 bytes)',
    };
  }

  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      sanitizedFilename: '',
      detectedMimeType: '',
      error: `File size (${(buffer.length / (1024 * 1024)).toFixed(2)} MB) exceeds maximum allowed limit of 15 MB`,
    };
  }

  // 2. Check extension blocklist
  const sanitized = sanitizeFilename(originalFilename);
  const ext = path.extname(sanitized).toLowerCase();

  if (BLOCKED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      sanitizedFilename: sanitized,
      detectedMimeType: '',
      error: `Executable or script file type is strictly prohibited: ${ext}`,
    };
  }

  // 3. Detect magic bytes
  const magic = detectMagicBytes(buffer);
  if (!magic) {
    // If magic bytes could not be detected, check if declared MIME type is acceptable text
    if (declaredMimeType === 'text/plain' || declaredMimeType === 'text/csv') {
      return {
        valid: true,
        sanitizedFilename: sanitized,
        detectedMimeType: declaredMimeType,
      };
    }

    return {
      valid: false,
      sanitizedFilename: sanitized,
      detectedMimeType: '',
      error: 'Unrecognized file format or corrupted binary data. Allowed formats: PDF, PNG, JPG/JPEG, TIFF, CSV, TXT.',
    };
  }

  // Return verified result
  return {
    valid: true,
    sanitizedFilename: sanitized,
    detectedMimeType: magic.mimeType,
  };
}
