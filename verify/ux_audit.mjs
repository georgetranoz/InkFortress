/**
 * Authenticated author-to-reader browser regression.
 * Run with `npm run verify:browser` after installing Playwright Chromium.
 * Uses an isolated real application database, normal registration/session cookies,
 * manual expert proposals and explicitly labelled injected provider states. No production services, credentials or auth bypass.
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createApp } from '../server/app.mjs';

const words = Array.from({length: 100}, () => 'The observatory held its breath.').join(' ');
const dataDir = await mkdtemp(join(tmpdir(), 'inkfortress-browser-'));
const server = createApp({dataDir, env: {}});
let browser;
try {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
  const context = await browser.newContext({viewport: {width: 1440, height: 1000}, acceptDownloads: true});
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const go = async name => { await page.locator(`.nav-btn[data-module="${name}"]`).click(); await page.locator(`#module-${name}`).waitFor({state: 'visible'}); };
  const saved = async () => { await page.locator('#save-indicator[data-state="saved"]').waitFor(); };
  const download = async (target, extension) => {
    const pending = page.waitForEvent('download'); await target.click(); const file = await pending;
    assert.ok(file.suggestedFilename().endsWith(extension));
    assert.equal(await file.failure(), null);
    const stream = await file.createReadStream(); const chunks = []; for await (const chunk of stream) chunks.push(chunk);
    const bytes = Buffer.concat(chunks); assert.ok(bytes.length > 100, 'Download contains an actual publication'); return bytes;
  };
  const credentials = async password => {
    await page.getByLabel('Email', {exact: true}).fill('author@example.test');
    await page.getByLabel('Password', {exact: true}).fill(password);
  };
  const firstPassword = 'Browser-regression-passphrase-2026';
  const nextPassword = 'Recovered-regression-passphrase-2026';
  await page.goto(origin);
  await page.locator('#auth-toggle').click();
  await credentials(firstPassword);
  await page.getByRole('button', {name: 'Create account', exact: true}).click();
  await page.locator('.recovery-code').waitFor();
  const recoveryCode = await page.locator('.recovery-code').textContent();
  assert.ok(recoveryCode.trim(), 'Registration presents a recovery code');
  await page.locator('#continue-recovery').click();
  await page.locator('#app').waitFor({state: 'visible'});
  await saved();
  await page.locator('#signout-button').click();
  await credentials('Incorrect-regression-password');
  await page.getByRole('button', {name: 'Sign in', exact: true}).click();
  await page.locator('#auth-error').waitFor({state: 'visible'});
  assert.ok((await page.locator('#auth-error').textContent()).trim());
  await page.locator('#auth-recover').click();
  await page.getByLabel('Email', {exact: true}).fill('author@example.test');
  await page.getByLabel('Recovery code', {exact: true}).fill(recoveryCode);
  await page.getByLabel('New password', {exact: true}).fill(nextPassword);
  await page.getByRole('button', {name: 'Recover account', exact: true}).click();
  await page.locator('.recovery-code').waitFor();
  assert.notEqual(await page.locator('.recovery-code').textContent(), recoveryCode, 'Recovery rotates the one-use code');
  await page.locator('#continue-recovery').click();
  await page.locator('#app').waitFor({state: 'visible'});
  await page.locator('#signout-button').click();
  await credentials(firstPassword);
  await page.getByRole('button', {name: 'Sign in', exact: true}).click();
  await page.locator('#auth-error').waitFor({state: 'visible'});
  await credentials(nextPassword);
  await page.getByRole('button', {name: 'Sign in', exact: true}).click();
  await page.locator('#app').waitFor({state: 'visible'});
  const integrations = await (await context.request.get(`${origin}/api/integrations`)).json();
  assert.equal(integrations.aiConfigured, false, 'The fixture must not inherit a live expert connection');
  assert.equal(integrations.stripeConfigured, false, 'The fixture must not inherit live payment credentials');
  // First account boot creates a blank book through the normal CSRF-protected API.
  const projects = await (await context.request.get(`${origin}/api/projects`)).json();
  assert.equal(projects.projects.length, 1);
  const projectId = projects.projects[0].id;
  const serverProject = async () => (await (await context.request.get(`${origin}/api/projects/${projectId}`)).json()).state;
  assert.equal((await serverProject()).scenes.length, 0, 'New author starts with a blank book');
  await page.locator('#project-title').fill('The Southern Observatory');
  await go('write');
  await page.getByRole('button', {name: 'Create first scene', exact: true}).waitFor();
  assert.equal(await page.locator('#manuscript').getAttribute('contenteditable'), 'false');
  await page.getByRole('button', {name: 'Create first scene', exact: true}).click();
  await page.locator('#manuscript').fill('A page waiting for its story.');
  await page.evaluate(() => { window.__auditMarker = 'same-author-session'; });

  await go('plan');
  await page.locator('#plan-new-character').click();
  await page.locator('#plan-detail .ee-name').fill('Élodie Tran');
  await page.locator('#plan-detail .ee-summary').fill('An astronomer listening for a lost constellation.');
  await page.locator('#plan-detail .ee-bio').fill('Élodie keeps a handwritten atlas.');
  await go('plot');
  await page.getByRole('button', {name: '+ Act', exact: true}).click();
  await page.getByRole('button', {name: '+ Beat', exact: true}).click();
  await page.getByRole('textbox', {name: 'Beat title', exact: true}).fill('The missing constellation');
  await page.getByRole('textbox', {name: 'Beat summary', exact: true}).fill('Élodie finds a gap in the atlas.');
  await page.getByLabel('Linked wiki entries').selectOption({label: 'Élodie Tran'});
  await page.getByRole('button', {name: 'Create draft', exact: true}).click();
  await page.locator('#module-write').waitFor({state: 'visible'});
  assert.equal(await page.locator('#scene-heading').textContent(), 'The missing constellation');
  await page.locator('#manuscript').fill(words + ' ');
  await page.locator('#manuscript').press('End');
  await page.keyboard.insertText('@Élo');
  await page.locator('#mention-popup').waitFor({state: 'visible'});
  assert.match(await page.locator('#mention-popup .mention-item').first().textContent(), /Élodie Tran/);
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#manuscript .iref').textContent(), 'Élodie Tran');
  assert.match(await page.locator('#scene-words').textContent(), /50[0-9]/, 'Word count covers the real draft');
  await page.locator('#manuscript .iref').click();
  await page.locator('#quickref .ee-bio').fill('Updated mid-draft: the atlas records vanished stars.');
  await page.locator('#quickref .ee-name').fill('Élodie Tran-Cassel');
  await page.waitForFunction(() => document.querySelector('#manuscript .iref')?.textContent === 'Élodie Tran-Cassel');
  await page.locator('#quickref-close').click();
  await page.waitForFunction(() => document.activeElement?.id === 'manuscript');
  await page.keyboard.insertText(' She opened the atlas.');
  assert.match(await page.locator('#manuscript').textContent(), /She opened the atlas/);

  await go('edit');
  await page.locator('.scene-select-button').filter({hasText: 'The missing constellation'}).click();
  await page.getByRole('button', {name: '+ Chapter', exact: true}).click();
  await page.getByRole('textbox', {name: 'Rename chapter', exact: true}).fill('Part One — First Light');
  // Immediate navigation is deliberate: renames must persist without blur/change.
  await go('plot');
  await page.getByRole('button', {name: 'Open draft', exact: true}).click();
  await go('edit');
  await page.locator('.scene-select-button').filter({hasText: 'Scene 1'}).click();
  await page.getByRole('combobox', {name: 'Scene chapter', exact: true}).selectOption({label: 'Part One — First Light'});
  await page.getByRole('button', {name: 'Move scene earlier', exact: true}).last().click();
  await go('write');
  const sceneOptions = await page.locator('#scene-select option').allTextContents();
  assert.match(sceneOptions[0], /The missing constellation/);
  await page.getByRole('button', {name: 'Save version', exact: true}).click();
  assert.ok(await page.locator('#scene-versions option').count() > 1);
  assert.equal(await page.evaluate(() => window.__auditMarker), 'same-author-session', 'Connected authoring does not reload the page');
  await saved();
  await page.reload();
  await page.locator('#app').waitFor({state: 'visible'});
  await go('plot'); await page.getByRole('button', {name: 'Open draft', exact: true}).click();
  assert.match(await page.locator('#manuscript').textContent(), /Élodie Tran-Cassel/);
  assert.match(await page.locator('#manuscript').textContent(), /She opened the atlas/);
  const persisted = await serverProject();
  assert.equal(persisted.chapters[0].title, 'Part One — First Light');
  assert.ok(Object.values(persisted.beats).some(beat => beat.sceneId && beat.entityIds.length === 1));

  await page.getByRole('button', {name: 'Draft with expert', exact: true}).click();
  await page.locator('#module-experts').waitFor({state: 'visible'});
  const originalText = await page.locator('#manuscript').textContent();
  await page.getByLabel('Editable proposal or your own deliverable').fill('At dawn, the southern sky returned her answer.');
  assert.equal(await page.locator('#manuscript').textContent(), originalText, 'A proposal does not silently replace the draft');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', {name: 'Accept and replace scene', exact: true}).click();
  await go('write');
  assert.match(await page.locator('#manuscript').textContent(), /southern sky returned her answer/);
  assert.ok((await page.locator('#scene-versions option').allTextContents()).some(label => label.includes('Before expert replacement')));

  // Controlled browser transport responses exercise both credential-block branches.
  // They are simulations, never evidence of a live provider or payment succeeding.
  await go('experts');
  const proposal = page.getByLabel('Editable proposal or your own deliverable');
  const expertMessage = page.locator('#module-experts [data-message]');
  await page.getByRole('button', {name: 'Request expert proposal', exact: true}).click();
  await expertMessage.filter({hasText: 'Expert request failed:'}).waitFor();
  const previousProposal = await proposal.inputValue();
  await page.route('**/api/experts', route => route.fulfill({status: 200, json: {content: 'SIMULATED: The atlas opened a doorway.', model: 'controlled-test-provider', truncated: true}}));
  await page.getByRole('button', {name: 'Request expert proposal', exact: true}).click();
  await expertMessage.filter({hasText: 'Partial proposal received'}).waitFor();
  assert.match(await proposal.inputValue(), /SIMULATED:/);
  await page.unroute('**/api/experts');
  await page.route('**/api/experts', route => route.fulfill({status: 200, json: {content: 'SIMULATED: The atlas opened a doorway to dawn.', model: 'controlled-test-provider', truncated: false}}));
  await page.getByRole('button', {name: 'Request expert proposal', exact: true}).click();
  await expertMessage.filter({hasText: 'Proposal received.'}).waitFor();
  const generatedProposal = await proposal.inputValue();
  assert.match(generatedProposal, /doorway to dawn/);
  await page.getByRole('button', {name: 'Reject proposal', exact: true}).click();
  await expertMessage.filter({hasText: 'Proposal marked rejected'}).waitFor();
  assert.equal(await page.locator('#manuscript').textContent(), 'At dawn, the southern sky returned her answer.');
  await page.unroute('**/api/experts');
  await page.route('**/api/experts', route => route.fulfill({status: 502, json: {error: 'SIMULATED provider unavailable'}}));
  await page.getByRole('button', {name: 'Request expert proposal', exact: true}).click();
  await expertMessage.filter({hasText: 'SIMULATED provider unavailable'}).waitFor();
  assert.equal(await proposal.inputValue(), generatedProposal, 'Provider failure preserves the previous proposal');
  await page.unroute('**/api/experts');
  await proposal.fill(previousProposal);

  await go('publish');
  await page.locator('#module-publish').getByLabel('Author / pen name', {exact: true}).fill('George Tran');
  await page.getByLabel('Book description', {exact: true}).fill('An astronomer discovers an impossible absence in the southern sky.');
  await page.getByRole('button', {name: 'Save book details', exact: true}).click();
  const epub = await download(page.getByRole('button', {name: 'Download EPUB', exact: true}), '.epub');
  assert.equal(epub.subarray(0, 2).toString(), 'PK');
  const text = await download(page.getByRole('button', {name: 'Plain text', exact: true}), '.txt');
  assert.match(text.toString(), /Part One — First Light/);
  assert.match(text.toString(), /southern sky returned her answer/);

  await go('launch');
  await page.getByLabel('Target launch date').fill('2030-11-15');
  await page.getByRole('button', {name: 'Add planning template', exact: true}).click();
  assert.equal(await page.locator('.launch-task').count(), 12);
  await page.getByRole('button', {name: 'Add planning template', exact: true}).click();
  assert.equal(await page.locator('.launch-task').count(), 12, 'Repeated template action does not duplicate tasks');

  await go('sell');
  await page.getByLabel('Sales page address').fill('southern-observatory');
  await page.getByLabel('Book price').fill('0');
  await page.getByLabel('Description', {exact: true}).fill('A free digital edition of the Southern Observatory.');
  await page.getByRole('button', {name: 'Save listing & EPUB edition', exact: true}).click();
  await page.getByRole('button', {name: 'Enable sales page', exact: true}).waitFor();
  await page.waitForFunction(() => document.querySelector('#commerce-status')?.textContent.includes('saved as a draft'));
  await page.getByRole('button', {name: 'Enable sales page', exact: true}).click();
  await page.getByRole('link', {name: 'Open sales page ↗'}).waitFor();
  // Reader gets no author cookies. Download must come through public fulfilment.
  const readerContext = await browser.newContext({acceptDownloads: true});
  const reader = await readerContext.newPage();
  await reader.goto(`${origin}/store/southern-observatory`);
  await reader.getByRole('button', {name: 'Get free EPUB', exact: true}).click();
  const pendingReaderDownload = reader.waitForEvent('download');
  await reader.getByRole('link', {name: 'Download your EPUB', exact: true}).click();
  const delivered = await pendingReaderDownload;
  assert.ok(delivered.suggestedFilename().endsWith('.epub'));
  assert.equal(await delivered.failure(), null, 'Reader receives the saved edition');
  const deliveredChunks = []; for await (const chunk of await delivered.createReadStream()) deliveredChunks.push(chunk);
  const deliveredBytes = Buffer.concat(deliveredChunks);
  assert.ok(deliveredBytes.length > 100);
  assert.equal(deliveredBytes.subarray(0, 2).toString(), 'PK', 'Fulfilment returns an actual EPUB archive');
  await reader.goto(`${origin}/store/southern-observatory?cancelled=1`);
  await reader.locator('#status').filter({hasText: 'Checkout cancelled'}).waitFor();
  await reader.route('**/api/store/southern-observatory/checkout', route => route.fulfill({status: 503, json: {error: 'SIMULATED payment credentials unavailable'}}));
  await reader.getByRole('button', {name: 'Get free EPUB', exact: true}).click();
  await reader.locator('#status').filter({hasText: 'SIMULATED payment credentials unavailable'}).waitFor();
  assert.equal(await reader.locator('#buy').isEnabled(), true, 'Checkout failures allow retry');
  assert.equal(await reader.locator('#download a').count(), 0, 'Failed checkout grants no download');
  await reader.route('**/api/orders/claim?*', route => route.fulfill({status: 200, json: {}}));
  await reader.goto(`${origin}/store/southern-observatory?session_id=simulated-pending`);
  await reader.locator('#status').filter({hasText: 'still being confirmed'}).waitFor();
  assert.equal(await reader.locator('#download a').count(), 0, 'Pending payment grants no download');
  await reader.unroute('**/api/orders/claim?*');
  await reader.route('**/api/orders/claim?*', route => route.fulfill({status: 403, json: {error: 'SIMULATED refunded order: access revoked'}}));
  await reader.goto(`${origin}/store/southern-observatory?session_id=simulated-refunded`);
  await reader.locator('#status').filter({hasText: 'access revoked'}).waitFor();
  assert.equal(await reader.locator('#download a').count(), 0);
  await readerContext.close();
  await page.getByRole('button', {name: 'Refresh', exact: true}).click();
  await page.locator('#commerce-orders tbody tr').waitFor();
  assert.match(await page.locator('#commerce-orders').textContent(), /free/);
  await saved();
  // Narrow-screen checks deliberately inspect the whole document, not just cards.
  for (const width of [390, 768]) {
    await page.setViewportSize({width, height: 844});
    for (const module of ['desk', 'plan', 'plot', 'write', 'edit', 'experts', 'publish', 'launch', 'sell']) {
      await go(module);
      const dimensions = await page.evaluate(() => ({viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth}));
      assert.ok(dimensions.content <= dimensions.viewport + 1, `${module} overflows at ${width}px: ${JSON.stringify(dimensions)}`);
      assert.ok(await page.locator(`#module-${module}`).isVisible(), `Navigation opens ${module} at ${width}px`);
    }
  }
  assert.deepEqual(errors, [], 'No uncaught browser errors');
  console.log('Author-to-reader browser regression passed: UI registration/login/recovery, blank book, wiki, storyboard, Unicode references, revision, persistence, expert acceptance, simulated provider failures/success, exports, launch, free delivery and mobile navigation. Live providers were not tested.');
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await rm(dataDir, {recursive: true, force: true});
}
