// Node runner for database backup
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

function runBackup() {
  const dbPath = path.resolve(process.cwd(), 'prisma', 'dev.db');
  const backupDir = path.resolve(process.cwd(), 'backups');

  if (!fs.existsSync(dbPath)) {
    console.error(`Database not found at ${dbPath}`);
    process.exit(1);
  }

  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.resolve(backupDir, `sqlite-backup-${timestamp}.db`);

  fs.copyFileSync(dbPath, backupPath);

  // Check magic bytes
  const fd = fs.openSync(backupPath, 'r');
  const buf = Buffer.alloc(16);
  fs.readSync(fd, buf, 0, 16, 0);
  fs.closeSync(fd);

  if (buf.toString('utf8') !== 'SQLite format 3\0') {
    console.error('Backup failed: invalid SQLite header');
    process.exit(1);
  }

  const stats = fs.statSync(backupPath);
  console.log(`[BACKUP] Successfully created SQLite backup: ${backupPath} (${(stats.size / 1024).toFixed(1)} KB)`);
}

runBackup();
