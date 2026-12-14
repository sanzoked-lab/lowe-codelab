import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dataDir = resolve(process.env.DATA_DIR ?? join(process.cwd(), 'server', 'data'));
const dbPath = join(dataDir, 'lowe.db');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const target = resolve(
  process.argv[2] ?? process.env.BACKUP_FILE ?? join(dataDir, 'backups', `lowe-${stamp}.db`),
);

mkdirSync(dirname(target), { recursive: true });
const db = new DatabaseSync(dbPath);
try {
  db.exec('PRAGMA wal_checkpoint(FULL)');
  const escaped = target.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);
  console.log(`Backup written to ${target}`);
} finally {
  db.close();
}
