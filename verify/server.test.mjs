import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';
import { createApp } from '../server/app.mjs';

async function fixture(t, extraEnv = {}, mockFetch = fetch) {
  const dir = mkdtempSync(join(tmpdir(), 'inkfortress-test-'));
  const env = { ...extraEnv }, app = createApp({ dataDir: dir, env, fetch: mockFetch });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.address().port}`;
  if (env.PUBLIC_BASE_URL === 'dynamic') env.PUBLIC_BASE_URL = base;
  t.after(async () => { await new Promise(resolve => app.close(resolve)); rmSync(dir, { recursive: true, force: true }); });
  async function api(path, method = 'GET', body, auth, headers = {}) {
    const response = await fetch(base + path, { method, headers: { Origin: base, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth ? { Cookie: auth.cookie, 'X-CSRF-Token': auth.csrfToken } : {}), ...headers }, ...(body ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}) });
    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('json') ? await response.json() : await response.text();
    return { status: response.status, data, headers: response.headers };
  }
  async function register(email = 'author@example.com') {
    const response = await api('/api/auth/register', 'POST', { email, password: 'a strong passphrase' });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    return { ...response.data, cookie: response.headers.get('set-cookie').split(';')[0] };
  }
  return { api, register, base, app, env, dir };
}

test('auth isolation, CSRF, optimistic revisions, durable state and private-file denial', async t => {
  const { api, register, base } = await fixture(t);
  const alice = await register(), bob = await register('bob@example.com');
  assert.deepEqual((await api('/api/session')).data, { user: null });
  assert.equal((await api('/api/session', 'GET', null, alice)).data.user.email, 'author@example.com');
  assert.equal((await api('/api/projects')).status, 401);
  assert.equal((await api('/api/projects', 'POST', { state: {} }, { ...alice, csrfToken: 'bad' })).status, 403);
  assert.equal((await api('/api/projects', 'POST', { state: {} }, alice, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await api('/api/auth/register', 'POST', {}, null, { Origin: '' })).status, 403);
  assert.equal((await api('/api/auth/login', 'POST', { email: 'preview@example.com', password: 'preview secure password' }, null, { Origin: `http://terminal.local:${new URL(base).port}` })).status, 401, 'Known local preview origin reaches auth validation');
  assert.equal((await api('/api/auth/login', 'POST', {}, null, { Origin: 'http://terminal.local:1' })).status, 403);
  const created = await api('/api/projects', 'POST', { title: 'Novel', state: { meta: { title: 'Novel' }, manuscript: 'Opening' } }, alice);
  assert.equal(created.status, 201);
  const path = `/api/projects/${created.data.id}`;
  assert.equal((await api(path, 'GET', null, bob)).status, 404);
  assert.equal((await api(path, 'PUT', { state: {}, revision: 1 }, bob)).status, 404);
  assert.equal((await api('/api/projects', 'GET', null, bob)).data.projects.length, 0);
  assert.equal((await api(path, 'PUT', { state: { manuscript: 'Chapter two' }, revision: 1 }, alice)).data.revision, 2);
  assert.equal((await api(path, 'PUT', { state: { manuscript: 'Stale' }, revision: 1 }, alice)).status, 409);
  assert.equal((await api(path, 'GET', null, alice)).data.state.manuscript, 'Chapter two');
  for (const file of ['/server/app.mjs', '/.env', '/.git/config', '/.data/inkfortress.sqlite', '/package.json']) assert.equal((await api(file)).status, 404);
  assert.equal((await api('/', 'GET')).status, 200);
  for (const file of ['/src/main.js', '/src/lib/api.js', '/src/workspace.css', '/src/modules/authoring.css']) assert.equal((await api(file)).status, 200);
  assert.equal((await api('/api/auth/logout', 'POST', {}, alice)).status, 200);
  assert.equal((await api('/api/projects', 'GET', null, alice)).status, 401);
});

test('recovery rotates one-time codes and invalidates existing sessions', async t => {
  const { api, register } = await fixture(t); const original = await register();
  assert.match(original.recoveryCode, /^[a-f0-9]{48}$/);
  assert.equal((await api('/api/auth/recover', 'POST', { email: original.user.email, recoveryCode: 'wrong', password: 'new secure password' })).status, 401);
  const recovered = await api('/api/auth/recover', 'POST', { email: original.user.email, recoveryCode: original.recoveryCode, password: 'new secure password' });
  assert.equal(recovered.status, 200); assert.notEqual(recovered.data.recoveryCode, original.recoveryCode);
  assert.equal((await api('/api/projects', 'GET', null, original)).status, 401);
  assert.equal((await api('/api/auth/recover', 'POST', { email: original.user.email, recoveryCode: original.recoveryCode, password: 'third secure password' })).status, 401);
  assert.equal((await api('/api/auth/login', 'POST', { email: original.user.email, password: 'a strong passphrase' })).status, 401);
  assert.equal((await api('/api/auth/login', 'POST', { email: original.user.email, password: 'new secure password' })).status, 200);
});

test('AI unconfigured state is explicit; test provider mock exercises real transport contract and errors', async t => {
  const unconfigured = await fixture(t); const author = await unconfigured.register();
  assert.equal((await unconfigured.api('/api/integrations')).data.ai, false);
  assert.equal((await unconfigured.api('/api/experts', 'POST', { role: 'coauthor', prompt: 'Write' }, author)).status, 503);
  let calls = 0;
  const configured = await fixture(t, { COAUTHOR_API_KEY: 'test-only-key', COAUTHOR_API_BASE: 'https://test-provider.invalid/v1', COAUTHOR_MODEL: 'test-model' }, async (url, opts) => {
    assert.equal(url, 'https://test-provider.invalid/v1/chat/completions'); assert.equal(opts.headers.Authorization, 'Bearer test-only-key');
    assert.equal(JSON.parse(opts.body).model, 'test-model'); assert.equal(JSON.parse(opts.body).max_tokens, 4000); assert.equal(JSON.parse(opts.body).max_completion_tokens, undefined); calls++;
    return new Response(JSON.stringify(calls === 1 ? { choices: [{ message: { content: 'Test fixture editorial suggestion' } }], model: 'test-model' } : { error: 'test failure' }), { status: calls === 1 ? 200 : 401 });
  });
  const signed = await configured.register();
  assert.equal((await configured.api('/api/experts', 'POST', { role: '__proto__', prompt: 'Invalid role' }, signed)).status, 400);
  assert.equal((await configured.api('/api/integrations')).data.ai, true);
  assert.equal((await configured.api('/api/experts', 'POST', { role: 'developmental-editor', prompt: 'Review', context: { manuscript: 'Sample' } }, signed)).data.content, 'Test fixture editorial suggestion');
  const rejected = await configured.api('/api/experts', 'POST', { role: 'publicity', prompt: 'Review' }, signed);
  assert.equal(rejected.status, 502); assert.ok(!JSON.stringify(rejected.data).includes('test-only-key'));
});

async function publication(api, author, overrides = {}) {
  const project = await api('/api/projects', 'POST', { title: 'Book', state: {} }, author);
  const path = `/api/projects/${project.data.id}/product`;
  const payload = { slug: 'a-great-book', title: 'A great book', description: 'A novel', price: 0, currency: 'aud', filename: 'book.txt', contentBase64: Buffer.from('First edition').toString('base64'), mimeType: 'text/plain', ...overrides };
  const saved = await api(path, 'POST', payload, author); assert.equal(saved.status, 201, JSON.stringify(saved.data));
  return { path, product: saved.data.product, payload };
}

test('free publication, private draft, immutable edition download and paid config gate', async t => {
  const { api, register } = await fixture(t), author = await register(), other = await register('other@example.com');
  const { path, payload } = await publication(api, author);
  assert.equal((await api('/api/store/a-great-book')).status, 404);
  assert.equal((await api(path, 'GET', null, other)).status, 404);
  assert.equal((await api(path + '/status', 'POST', { status: 'published' }, author)).status, 200);
  const checkout = await api('/api/store/a-great-book/checkout', 'POST', {});
  assert.equal(checkout.status, 200); assert.equal(checkout.data.free, true); assert.ok(checkout.data.url.startsWith('/api/download/'));
  assert.equal((await api(checkout.data.downloadUrl)).data, 'First edition');
  assert.equal((await api(path, 'POST', { ...payload, contentBase64: Buffer.from('Second edition').toString('base64') }, author)).status, 201);
  assert.equal((await api(checkout.data.downloadUrl)).data, 'First edition');
  assert.equal((await api('/api/store/a-great-book')).status, 404, 'Changing edition requires deliberate republish');
  assert.equal((await api(path, 'POST', { ...payload, price: 9.99 }, author)).status, 201);
  assert.equal((await api(path + '/status', 'POST', { status: 'published' }, author)).status, 503);
});

test('test Stripe transport: verified claim, signed idempotent webhook, immutable download and refund revocation', async t => {
  let paidSession, checkoutCount = 0;
  const { api, register } = await fixture(t, { STRIPE_SECRET_KEY: 'sk_test_fixture', STRIPE_WEBHOOK_SECRET: 'whsec_fixture', PUBLIC_BASE_URL: 'dynamic' }, async (url, options) => {
    if (options.method === 'POST') {
      const params = options.body; checkoutCount++;
      paidSession = { id: `cs_test_fixture123456789_${checkoutCount}`, url: 'https://checkout.stripe.com/test-fixture', status: 'complete', payment_status: 'paid', payment_intent: `pi_fixture_${checkoutCount}`, amount_total: Number(params.get('line_items[0][price_data][unit_amount]')), currency: params.get('line_items[0][price_data][currency]'), metadata: { productId: params.get('metadata[productId]'), versionId: params.get('metadata[versionId]') } };
      return new Response(JSON.stringify(paidSession));
    }
    return new Response(JSON.stringify(paidSession));
  });
  const author = await register(); const { path } = await publication(api, author, { price: 8.99 });
  assert.equal((await api(path + '/status', 'POST', { status: 'published' }, author)).status, 200);
  assert.equal((await api('/api/store/a-great-book/checkout', 'POST', {})).status, 200);
  assert.equal(paidSession.amount_total, 899);
  paidSession.payment_status = 'unpaid';
  assert.equal((await api('/api/orders/claim?session_id=' + paidSession.id)).status, 409);
  paidSession.payment_status = 'paid'; paidSession.amount_total = 1;
  assert.equal((await api('/api/orders/claim?session_id=' + paidSession.id)).status, 409);
  paidSession.amount_total = 899;
  assert.equal((await api('/api/stripe/webhook', 'POST', { id: 'fake' })).status, 400);
  async function webhook(id, type, object, stale = false) {
    const raw = JSON.stringify({ id, type, data: { object } }), stamp = Math.floor(Date.now() / 1000) - (stale ? 600 : 0);
    const signature = createHmac('sha256', 'whsec_fixture').update(`${stamp}.${raw}`).digest('hex');
    return api('/api/stripe/webhook', 'POST', raw, null, { 'stripe-signature': `t=${stamp},v1=${signature}` });
  }
  assert.equal((await webhook('evt_old', 'checkout.session.completed', paidSession, true)).status, 400);
  assert.equal((await webhook('evt_paid', 'checkout.session.completed', paidSession)).status, 200);
  assert.equal((await webhook('evt_paid', 'checkout.session.completed', paidSession)).status, 200);
  const claim = await api('/api/orders/claim?session_id=' + paidSession.id); assert.equal(claim.status, 200);
  assert.equal((await api(claim.data.downloadUrl)).data, 'First edition');
  assert.equal((await api(path, 'GET', null, author)).data.product.orders.length, 1);
  assert.equal((await webhook('evt_refund', 'charge.refunded', { payment_intent: paidSession.payment_intent })).status, 200);
  assert.equal((await api(claim.data.downloadUrl)).status, 410);
  assert.equal((await api('/api/orders/claim?session_id=' + paidSession.id)).status, 410);
  // Stripe may deliver refund events before checkout completion; never restore refunded access.
  assert.equal((await api('/api/store/a-great-book/checkout', 'POST', {})).status, 200);
  assert.equal((await webhook('evt_early_refund', 'charge.refunded', { payment_intent: paidSession.payment_intent })).status, 200);
  assert.equal((await webhook('evt_late_completion', 'checkout.session.completed', paidSession)).status, 200);
  assert.equal((await api('/api/orders/claim?session_id=' + paidSession.id)).status, 410);
  assert.equal((await api(path, 'GET', null, author)).data.product.orders.length, 1);
});

test('SQLite preserves accounts, sessions and project revisions across server restart', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'inkfortress-persist-'));
  let app;
  t.after(async () => { if (app?.listening) await new Promise(resolve => app.close(resolve)); rmSync(dir, { recursive: true, force: true }); });
  async function start() { app = createApp({ dataDir: dir, env: {} }); await new Promise(resolve => app.listen(0, '127.0.0.1', resolve)); return `http://127.0.0.1:${app.address().port}`; }
  let base = await start();
  const response = await fetch(base + '/api/auth/register', { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'persist@example.com', password: 'durable secure passphrase' }) });
  const auth = await response.json(), cookie = response.headers.get('set-cookie').split(';')[0];
  const saved = await fetch(base + '/api/projects', { method: 'POST', headers: { Origin: base, Cookie: cookie, 'X-CSRF-Token': auth.csrfToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ state: { meta: { title: 'Durable novel' }, text: 'Preserve this.' } }) });
  const project = await saved.json(); assert.equal(saved.status, 201);
  await new Promise(resolve => app.close(resolve)); base = await start();
  const loaded = await fetch(base + '/api/projects/' + project.id, { headers: { Cookie: cookie } });
  const state = await loaded.json(); assert.equal(loaded.status, 200); assert.equal(state.state.text, 'Preserve this.'); assert.equal(state.revision, 1);
});


test('OpenAI token parameter compatibility and output-limit disclosure preserve partial text', async t => {
  let calls = 0;
  const { api, register } = await fixture(t, { OPENAI_API_KEY: 'test-only-openai-key', OPENAI_MODEL: 'test-o-series', COAUTHOR_MAX_OUTPUT_TOKENS: '999999' }, async (url, opts) => {
    assert.equal(url, 'https://api.openai.com/v1/chat/completions');
    const payload = JSON.parse(opts.body);
    assert.equal(payload.max_completion_tokens, 16000); assert.equal(payload.max_tokens, undefined);
    calls++;
    return new Response(JSON.stringify({ model: 'test-o-series', choices: [{ finish_reason: calls === 1 ? 'length' : 'stop', message: { content: calls === 1 ? 'An unfinished chapter worth keeping' : 'x'.repeat(60001) } }] }));
  });
  const author = await register();
  const partial = await api('/api/experts', 'POST', { role: 'coauthor', prompt: 'Draft a chapter' }, author);
  assert.equal(partial.status, 200); assert.equal(partial.data.truncated, true); assert.equal(partial.data.content, 'An unfinished chapter worth keeping');
  const capped = await api('/api/experts', 'POST', { role: 'coauthor', prompt: 'Continue' }, author);
  assert.equal(capped.status, 200); assert.equal(capped.data.truncated, true); assert.equal(capped.data.content.length, 60000);
});

test('production refuses insecure origins and exposes only minimal health with HTTPS headers', async t => {
  for (const PUBLIC_BASE_URL of [undefined, 'http://example.com', 'https://example.com/app', 'https://user:secret@example.com', 'https://example.com?x=1']) {
    assert.throws(() => createApp({ env: { NODE_ENV: 'production', PUBLIC_BASE_URL } }), /Production/);
  }
  const { api } = await fixture(t, { NODE_ENV: 'production', PUBLIC_BASE_URL: 'https://books.example.com' });
  const health = await api('/api/health');
  assert.equal(health.status, 200); assert.deepEqual(health.data, { status: 'ok' });
  assert.equal(health.headers.get('strict-transport-security'), 'max-age=31536000');
  const auth = await api('/api/auth/register', 'POST', { email: 'secure@example.com', password: 'a secure passphrase' }, null, { Origin: 'https://books.example.com' });
  assert.equal(auth.status, 200); assert.match(auth.headers.get('set-cookie'), /; Secure/);
  assert.equal((await api('/api/auth/login', 'POST', { email: 'secure@example.com', password: 'a secure passphrase' })).status, 403);
});

test('concurrent recovery consumes the code once and concurrent registration gives a controlled conflict', async t => {
  const { api, register } = await fixture(t), author = await register();
  const recovered = await Promise.all([1, 2].map(n => api('/api/auth/recover', 'POST', { email: author.user.email, recoveryCode: author.recoveryCode, password: `new secure password ${n}` })));
  assert.deepEqual(recovered.map(x => x.status).sort(), [200, 401]);
  assert.equal((await api('/api/session', 'GET', null, author)).data.user, null);
  const signups = await Promise.all([1, 2].map(() => api('/api/auth/register', 'POST', { email: 'race@example.com', password: 'a secure passphrase' })));
  assert.deepEqual(signups.map(x => x.status).sort(), [200, 409]);
});

test('credential-blocked AI simulations cover quota, malformed, empty, oversized and unavailable provider states without changing saved work', async t => {
  const cases = [
    () => new Response(JSON.stringify({ error: 'quota unavailable' }), { status: 429 }),
    () => new Response('not json'),
    () => new Response('null'),
    () => new Response(JSON.stringify({ choices: [] })),
    () => new Response(JSON.stringify({ choices: [{ message: { content: ' ' } }] })),
    () => new Response('x'.repeat(1024 * 1024 + 1)),
    () => { throw new Error('simulated provider network outage'); },
  ];
  let call = 0;
  const { api, register } = await fixture(t, { COAUTHOR_API_KEY: 'fixture-not-live' }, async () => cases[call++]());
  const author = await register();
  const project = await api('/api/projects', 'POST', { state: { manuscript: 'Retain the original.' } }, author);
  for (let i = 0; i < cases.length; i++) {
    const result = await api('/api/experts', 'POST', { role: 'coauthor', prompt: 'Continue' }, author);
    assert.equal(result.status, 502, `simulation ${i}`);
    assert.ok(!JSON.stringify(result.data).includes('fixture-not-live'));
  }
  const retained = await api(`/api/projects/${project.data.id}`, 'GET', null, author);
  assert.equal(retained.data.state.manuscript, 'Retain the original.'); assert.equal(retained.data.revision, 1);
});

test('credential-blocked Stripe simulation rejects network failure, malformed response and wrong checkout identity', async t => {
  let mode = 'success', current;
  const { api, register } = await fixture(t, { STRIPE_SECRET_KEY: 'sk_test_fixture', STRIPE_WEBHOOK_SECRET: 'whsec_fixture', PUBLIC_BASE_URL: 'dynamic' }, async (url, options) => {
    if (mode === 'network') throw new Error('fixture connection failed');
    if (mode === 'malformed') return new Response('null');
    if (mode === 'rejected') return new Response('{"error":"invalid key"}', { status: 401 });
    if (options.method === 'POST') {
      current = { id: 'cs_test_expected123456789', url: 'https://checkout.stripe.com/test-fixture', status: 'complete', payment_status: 'paid', payment_intent: 'pi_fixture', amount_total: 999, currency: 'aud', metadata: { productId: options.body.get('metadata[productId]'), versionId: options.body.get('metadata[versionId]') } };
      return new Response(JSON.stringify(current));
    }
    return new Response(JSON.stringify({ ...current, id: 'cs_test_different123456789' }));
  });
  const author = await register(), { path } = await publication(api, author, { price: 9.99 });
  await api(path + '/status', 'POST', { status: 'published' }, author);
  for (mode of ['network', 'malformed', 'rejected']) assert.equal((await api('/api/store/a-great-book/checkout', 'POST', {})).status, 502);
  mode = 'success'; assert.equal((await api('/api/store/a-great-book/checkout', 'POST', {})).status, 200);
  assert.equal((await api('/api/orders/claim?session_id=' + current.id)).status, 502);
  assert.equal((await api(path, 'GET', null, author)).data.product.orders.length, 0);
});
