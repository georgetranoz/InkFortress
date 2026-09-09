import { accessSync, constants, existsSync, statSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspectDatabase } from './database.mjs';

/** Checks configuration presence only. No credential values or external calls enter this report. */
export function preflight(env = process.env) {
  const checks = [];
  const add = (id, status, detail) => checks.push({ id, status, detail });
  add('runtime', Number(process.versions.node.split('.')[0]) >= 24 ? 'passed' : 'failed', 'Node.js 24 or later required.');
  add('environment', env.NODE_ENV === 'production' ? 'passed' : 'failed', 'NODE_ENV must be production.');
  let validOrigin = false;
  try { const url = new URL(env.PUBLIC_BASE_URL); validOrigin = url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash && !['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname); } catch {}
  add('public-origin', validOrigin ? 'passed' : 'failed', 'PUBLIC_BASE_URL must be a public HTTPS origin without a path or credentials.');
  let writable = false;
  if (env.DATA_DIR && isAbsolute(env.DATA_DIR)) try { writable = statSync(env.DATA_DIR).isDirectory(); accessSync(env.DATA_DIR, constants.W_OK | constants.R_OK); } catch { writable = false; }
  add('data-directory', writable ? 'passed' : 'failed', 'DATA_DIR must be an existing writable absolute directory on a persistent volume; mount persistence requires operator verification.');
  if (writable && existsSync(resolve(env.DATA_DIR, 'inkfortress.sqlite'))) {
    try { inspectDatabase(resolve(env.DATA_DIR, 'inkfortress.sqlite')); add('database', 'passed', 'SQLite integrity and foreign keys verified.'); }
    catch { add('database', 'failed', 'Database integrity or schema check failed.'); }
  } else add('database', 'blocked', 'No existing database to inspect; initialise in the intended environment and re-run.');
  const key = env.COAUTHOR_API_KEY || env.OPENAI_API_KEY || env.GEMINI_API_KEY;
  add('ai-configuration', key ? 'passed' : 'blocked', key ? 'AI credential is present; validity is not verified.' : 'AI credential unavailable.');
  const stripe = env.STRIPE_SECRET_KEY;
  add('stripe-configuration', stripe && env.STRIPE_WEBHOOK_SECRET ? 'passed' : 'blocked', stripe && env.STRIPE_WEBHOOK_SECRET ? 'Stripe credential and webhook secret are present; validity is not verified.' : 'Stripe credential or webhook secret unavailable.');
  add('stripe-live-mode', stripe?.startsWith('sk_live_') ? 'passed' : 'blocked', 'Production sales require a live-mode secret after test-mode acceptance.');
  for (const [id, detail] of [
    ['ai-live-verification', 'Actual provider success and failure must be verified in the intended environment.'],
    ['stripe-live-verification', 'Test-mode checkout, signed webhook, delivery and refund acceptance must be recorded before live sales.'],
    ['hosting-verification', 'Verify TLS, a single server instance, persistent volume, restore drill and external backup retention.'],
  ]) add(id, 'blocked', detail);
  return { kind: 'configuration-preflight', productionReady: false, checks, note: 'Passed configuration checks are not live integration evidence. Resolve blocked checks with separately recorded acceptance evidence.' };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = preflight(); console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.checks.some(check => check.status === 'failed') ? 1 : result.checks.some(check => check.status === 'blocked') ? 2 : 0;
}
