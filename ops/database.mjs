import { DatabaseSync } from 'node:sqlite';
import { chmodSync, existsSync, mkdirSync, renameSync, rmSync, statSync, copyFileSync, constants } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

const tables = ['users', 'sessions', 'projects', 'products', 'versions', 'checkouts', 'orders', 'refunded_payments', 'webhook_events'];
export function inspectDatabase(filename) {
  if (!existsSync(filename) || !statSync(filename).isFile()) throw new Error('Database file does not exist.');
  const db = new DatabaseSync(filename, { readOnly: true });
  try {
    if (db.prepare('PRAGMA integrity_check').all().some(row => Object.values(row)[0] !== 'ok')) throw new Error('Database integrity check failed.');
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Database foreign-key check failed.');
    const present = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name));
    if (tables.some(table => !present.has(table))) throw new Error('Database is not an InkFortress database with the expected schema.');
    return { integrity: 'ok', tables: Object.fromEntries(tables.map(table => [table, db.prepare(`SELECT count(*) AS count FROM ${table}`).get().count])) };
  } finally { db.close(); }
}

/** SQLite creates a transactionally consistent snapshot including committed WAL writes. */
export function backupDatabase(source, destination) {
  source = resolve(source); destination = resolve(destination);
  if (source === destination || existsSync(destination)) throw new Error('Backup destination must be a new file.');
  inspectDatabase(source);
  mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
  const temporary = `${destination}.${randomUUID()}.tmp`;
  let db;
  try {
    db = new DatabaseSync(source, { readOnly: true });
    db.exec('PRAGMA busy_timeout=10000');
    db.prepare('VACUUM INTO ?').run(temporary);
    db.close(); db = null;
    chmodSync(temporary, 0o600);
    const result = inspectDatabase(temporary);
    // Exclusive creation preserves the no-overwrite guarantee.
    return publishBackup(temporary, destination, result);
  } finally { db?.close(); rmSync(temporary, { force: true }); }
}
function publishBackup(temporary, destination, result) {
  copyFileSync(temporary, destination, constants.COPYFILE_EXCL);
  chmodSync(destination, 0o600);
  return { ...result, destination };
}

/** Restore into a NEW directory only. Existing live data and WAL files are never overwritten. */
export function restoreDatabase(backup, targetDirectory) {
  inspectDatabase(backup);
  targetDirectory = resolve(targetDirectory);
  if (existsSync(targetDirectory)) throw new Error('Restore requires a new data directory. Stop the server and switch DATA_DIR after verification.');
  mkdirSync(dirname(targetDirectory), { recursive: true, mode: 0o700 });
  const staging = `${targetDirectory}.${randomUUID()}.restore`;
  mkdirSync(staging, { mode: 0o700 });
  try {
    const destination = resolve(staging, 'inkfortress.sqlite');
    copyFileSync(backup, destination, constants.COPYFILE_EXCL); chmodSync(destination, 0o600);
    // Revocation avoids restoring stale authenticated sessions after disaster recovery.
    const db = new DatabaseSync(destination);
    try { db.exec('DELETE FROM sessions; PRAGMA journal_mode=DELETE;'); } finally { db.close(); }
    const result = inspectDatabase(destination);
    // Claim target exclusively, then move the verified file into it.
    mkdirSync(targetDirectory, { mode: 0o700 });
    renameSync(destination, resolve(targetDirectory, 'inkfortress.sqlite'));
    return { ...result, destination: targetDirectory, sessionsRevoked: true };
  } finally { rmSync(staging, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [command, source, destination] = process.argv.slice(2);
  try {
    if (!source || !['check', 'backup', 'restore'].includes(command) || (command !== 'check' && !destination)) throw new Error('Usage: node ops/database.mjs check <database> | backup <database> <new-backup-file> | restore <backup-file> <new-data-directory>');
    console.log(JSON.stringify(command === 'check' ? inspectDatabase(source) : command === 'backup' ? backupDatabase(source, destination) : restoreDatabase(source, destination), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
