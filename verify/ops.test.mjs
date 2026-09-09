import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server/app.mjs';
import { backupDatabase, restoreDatabase, inspectDatabase } from '../ops/database.mjs';
import { preflight } from '../ops/preflight.mjs';

test('online backup captures committed WAL and restores manuscripts, orders and edition bytes while revoking sessions', async t => {
  const root = mkdtempSync(join(tmpdir(), 'inkfortress-ops-'));
  const dir = join(root, 'live'), app = createApp({ dataDir: dir, env: {} });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => app.close(resolve)); rmSync(root, { recursive: true, force: true }); });
  const db = new DatabaseSync(join(dir, 'inkfortress.sqlite'));
  try {
    db.exec("PRAGMA foreign_keys=ON; INSERT INTO users VALUES('u','author@example.test','hash','recovery','now'); INSERT INTO sessions VALUES('s','u','csrf',9999999999999); INSERT INTO projects VALUES('p','u','Novel','{\"text\":\"Unpublished words\"}',4,'now'); INSERT INTO products VALUES('prod','p','novel','published','v'); INSERT INTO versions VALUES('v','prod','Novel','Description',1200,'aud','novel.epub','application/epub+zip',X'504B0304','now'); INSERT INTO orders VALUES('o','paid-session','prod','v','download-token','pi','paid','now');");
    const backup = join(root, 'backups', 'snapshot.sqlite');
    const result = backupDatabase(join(dir, 'inkfortress.sqlite'), backup);
    assert.equal(result.tables.orders, 1); assert.equal(result.tables.sessions, 1);
    assert.equal(statSync(backup).mode & 0o777, 0o600);
    assert.throws(() => backupDatabase(join(dir, 'inkfortress.sqlite'), backup), /new file/);
    db.exec("UPDATE projects SET state='{}',revision=5 WHERE id='p';");
    const restored = join(root, 'restored');
    assert.equal(restoreDatabase(backup, restored).sessionsRevoked, true);
    const recovered = new DatabaseSync(join(restored, 'inkfortress.sqlite'), { readOnly: true });
    try {
      assert.equal(recovered.prepare('SELECT revision FROM projects').get().revision, 4);
      assert.equal(JSON.parse(recovered.prepare('SELECT state FROM projects').get().state).text, 'Unpublished words');
      assert.equal(recovered.prepare('SELECT token FROM orders').get().token, 'download-token');
      assert.equal(Buffer.from(recovered.prepare('SELECT content FROM versions').get().content).toString('hex'), '504b0304');
      assert.equal(recovered.prepare('SELECT count(*) AS n FROM sessions').get().n, 0);
    } finally { recovered.close(); }
    assert.throws(() => restoreDatabase(backup, dir), /new data directory/);
    assert.equal(db.prepare('SELECT revision FROM projects').get().revision, 5, 'live database was never overwritten');
  } finally { db.close(); }
});

test('backup rejects corrupt or unrelated files before creating a restore target', t => {
  const root = mkdtempSync(join(tmpdir(), 'inkfortress-corrupt-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, 'bad.sqlite'); writeFileSync(file, 'not sqlite');
  assert.throws(() => inspectDatabase(file));
  assert.throws(() => restoreDatabase(file, join(root, 'restore')));
  const unrelated = join(root, 'other.sqlite'); const db = new DatabaseSync(unrelated); db.exec('CREATE TABLE other(id)'); db.close();
  assert.throws(() => inspectDatabase(unrelated), /expected schema/);
});

test('preflight records missing, invalid and configured credentials without exposing secrets or claiming live success', t => {
  const root = mkdtempSync(join(tmpdir(), 'inkfortress-preflight-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  const missing = preflight({ NODE_ENV: 'production', DATA_DIR: root, PUBLIC_BASE_URL: 'https://books.example.com' });
  assert.equal(missing.checks.find(check => check.id === 'ai-configuration').status, 'blocked');
  assert.equal(missing.checks.find(check => check.id === 'public-origin').status, 'passed');
  for (const origin of ['http://books.example.com', 'https://books.example.com/path', 'https://user:secret@books.example.com', 'https://localhost']) {
    assert.equal(preflight({ PUBLIC_BASE_URL: origin }).checks.find(check => check.id === 'public-origin').status, 'failed');
  }
  const configured = preflight({ NODE_ENV: 'production', DATA_DIR: root, PUBLIC_BASE_URL: 'https://books.example.com', OPENAI_API_KEY: 'secret-ai-value', STRIPE_SECRET_KEY: 'sk_live_private-value', STRIPE_WEBHOOK_SECRET: 'secret-webhook-value' });
  assert.equal(configured.checks.find(check => check.id === 'ai-configuration').status, 'passed');
  assert.equal(configured.checks.find(check => check.id === 'ai-live-verification').status, 'blocked');
  assert.equal(configured.productionReady, false);
  assert.doesNotMatch(JSON.stringify(configured), /secret-ai-value|sk_live_private-value|secret-webhook-value/);
});
