import fs from 'node:fs';
import path from 'node:path';
import { db } from './database.js';

export function createBackup(outputDir = path.resolve('backups')) {
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const destPath = path.join(outputDir, `goldendrop-${stamp}.db`);
  const escaped = destPath.replace(/'/g, "''");

  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  db.exec(`VACUUM INTO '${escaped}';`);

  const stats = fs.statSync(destPath);
  return { path: destPath, sizeBytes: stats.size };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

if (isMain) {
  const result = createBackup();
  console.log(`SQLite backup created: ${result.path} (${result.sizeBytes} bytes)`);
}
