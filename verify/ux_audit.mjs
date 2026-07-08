/**
 * InkFortress UX Auditor — closed-loop verification of the "wow" flow.
 *
 * Simulates a high-speed writing session:
 *   1. Create a character in the Plan module.
 *   2. Switch to Write and draft ~500 words referencing that character
 *      via @-mention Smart-Referencing.
 *   3. Open the Quick-Ref side panel and edit the character's bio while
 *      the manuscript stays live; rename the character and require every
 *      manuscript chip to update instantly.
 *   4. Reorder scenes in the Edit module via drag-and-drop events and
 *      require the Write module's scene order to follow.
 *
 * FAIL conditions: any page reload, lost manuscript focus after closing
 * the panel, stale entity state anywhere, or module switches > 250 ms.
 *
 * Run:  node verify/ux_audit.mjs
 */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = 4173;

// Resolve the globally installed playwright (no local node_modules needed).
const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  playwright = createRequire('/opt/node22/lib/node_modules/_')('playwright');
}

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml',
};

function serve() {
  const server = http.createServer(async (req, res) => {
    try {
      const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
      const file = join(ROOT, path === '/' ? 'index.html' : path);
      if (!file.startsWith(ROOT)) throw new Error('forbidden');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  return new Promise((resolve) => server.listen(PORT, () => resolve(server)));
}

const results = [];
let failed = false;
function check(name, condition, detail = '') {
  results.push({ name, pass: !!condition, detail });
  if (!condition) failed = true;
  console.log(`${condition ? '  ✓' : '  ✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const WORDS = `The lens had waited eleven years for someone willing to say the word broken aloud.
She climbed the observatory stair with the ledger under one arm and the night wind arguing with the door.
Every chart in the archive told the same polite lie, and she was done being polite about the sky.`.split(/\s+/);

function makeDraft(words = 500) {
  const out = [];
  while (out.length < words) out.push(WORDS[out.length % WORDS.length]);
  return out.join(' ');
}

async function main() {
  const server = await serve();
  const browser = await playwright.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (err) => { check('no page errors', false, String(err)); });

  console.log('\n── InkFortress UX Audit ──────────────────────────────');
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForSelector('#module-write:not([hidden])');
  await page.evaluate(() => { window.__auditMarker = true; });

  // ── 1. Plan: create a character ─────────────────────────
  console.log('\n[1] Plan — create a character');
  await page.click('.nav-btn[data-module="plan"]');
  await page.waitForSelector('#module-plan:not([hidden])');
  await page.click('#plan-new-character');
  const nameField = page.locator('#plan-detail .ee-name');
  await nameField.fill('Seraphine Vale');
  await page.locator('#plan-detail .ee-summary').fill('A lamplighter who can hear starlight.');
  await page.locator('#plan-detail .ee-bio').fill('Seraphine keeps a ledger of every lamp she has ever lit.');
  check('character created in Story Bible', await page.evaluate(() =>
    Object.values(window.__IF_STORE.state.entities).some((e) => e.name === 'Seraphine Vale')));

  // ── 2. Write: 500 words + smart reference ───────────────
  console.log('\n[2] Write — 500-word draft with @-mention');
  const t0 = Date.now();
  await page.click('.nav-btn[data-module="write"]');
  await page.waitForSelector('#module-write:not([hidden])');
  const switchMs = Date.now() - t0;
  check('module switch is instant (<250ms)', switchMs < 250, `${switchMs}ms`);

  const wordsBefore = await page.evaluate(() => window.__IF_STORE.state.meta.wordsToday);
  await page.click('#manuscript');
  await page.keyboard.insertText(makeDraft(500) + ' ');
  await page.keyboard.type('@Sera', { delay: 20 });
  await page.waitForSelector('#mention-popup:not([hidden])');
  const topItem = await page.locator('#mention-popup .mention-item').first().textContent();
  check('mention popup suggests the new character', topItem.includes('Seraphine Vale'), topItem.trim());
  await page.keyboard.press('Enter');
  await page.waitForSelector('#manuscript .iref');
  const chipText = await page.locator('#manuscript .iref').first().textContent();
  check('smart-reference chip inserted', chipText === 'Seraphine Vale', chipText);

  const wordsAfter = await page.evaluate(() => window.__IF_STORE.state.meta.wordsToday);
  check('daily word counter tracked the sprint', wordsAfter - wordsBefore >= 500,
    `+${wordsAfter - wordsBefore} words today`);

  // ── 3. Quick-Ref: edit bio mid-manuscript ───────────────
  console.log('\n[3] Quick-Ref — edit the character without leaving the draft');
  const draftLenBefore = await page.evaluate(() =>
    document.getElementById('manuscript').textContent.length);
  await page.click('#manuscript .iref');
  await page.waitForSelector('#quickref.open');
  check('manuscript stays visible & intact behind the panel', await page.evaluate((len) => {
    const editor = document.getElementById('manuscript');
    return !editor.closest('.module').hidden && editor.textContent.length === len;
  }, draftLenBefore));

  await page.locator('#quickref .ee-bio').fill('Updated mid-draft: she also hears the lamps go dark.');
  await page.locator('#quickref .ee-name').fill('Seraphine Vale-Corvin');
  await page.waitForFunction(() =>
    document.querySelector('#manuscript .iref')?.textContent === 'Seraphine Vale-Corvin');
  check('renaming the entity relabels every manuscript chip live', true);

  await page.click('#quickref-close');
  await page.waitForFunction(() => document.activeElement?.id === 'manuscript');
  check('closing the panel hands the caret back to the manuscript', true);

  // Keep typing immediately — flow must not be broken.
  await page.keyboard.type(' She was waiting on the stair.', { delay: 5 });
  check('typing resumes instantly after panel round-trip', await page.evaluate(() =>
    document.getElementById('manuscript').textContent.includes('waiting on the stair')));

  check('Story Bible bio updated globally', await page.evaluate(() =>
    Object.values(window.__IF_STORE.state.entities)
      .some((e) => e.bio.includes('hears the lamps go dark'))));

  // ── 4. Edit: drag-and-drop restructure ──────────────────
  console.log('\n[4] Edit — reorder scenes by drag & drop');
  await page.click('.nav-btn[data-module="edit"]');
  await page.waitForSelector('#module-edit:not([hidden])');
  const orderBefore = await page.evaluate(() => window.__IF_STORE.state.scenes.map((s) => s.title));
  await page.evaluate(() => {
    const items = [...document.querySelectorAll('#edit-scene-list .scene-item')];
    const [src, dst] = [items.at(-1), items[0]];
    const dt = new DataTransfer();
    for (const [el, type] of [[src, 'dragstart'], [dst, 'dragover'], [dst, 'drop'], [src, 'dragend']]) {
      el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    }
  });
  const orderAfter = await page.evaluate(() => window.__IF_STORE.state.scenes.map((s) => s.title));
  check('drag & drop reorders the manuscript', orderAfter[0] === orderBefore.at(-1),
    `${orderBefore.join(' | ')} → ${orderAfter.join(' | ')}`);
  const writeOrder = await page.evaluate(() =>
    [...document.querySelectorAll('#scene-select option')].slice(0, -1).map((o) => o.textContent));
  check('Write module scene order follows instantly',
    JSON.stringify(writeOrder) === JSON.stringify(orderAfter), writeOrder.join(' | '));

  // ── 5. SPA integrity & persistence ──────────────────────
  console.log('\n[5] Integrity — zero reloads, state persisted');
  check('no page reload during the entire session',
    await page.evaluate(() => window.__auditMarker === true));
  await page.waitForTimeout(600); // let the debounced save flush
  check('project persisted to localStorage', await page.evaluate(() => {
    const raw = localStorage.getItem('inkfortress.project.v1');
    return !!raw && raw.includes('Seraphine Vale-Corvin');
  }));

  await browser.close();
  server.close();

  const passed = results.filter((r) => r.pass).length;
  console.log(`\n──────────────────────────────────────────────────────`);
  console.log(`${failed ? '✗ AUDIT FAILED' : '✓ AUDIT PASSED'} — ${passed}/${results.length} checks green\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
