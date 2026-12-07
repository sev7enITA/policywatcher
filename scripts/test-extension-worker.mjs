import assert from 'node:assert/strict';
import { after, test } from 'node:test';

let listener;
const previousChrome = Object.getOwnPropertyDescriptor(globalThis, 'chrome');
Object.defineProperty(globalThis, 'chrome', {
  configurable: true,
  value: { runtime: { id: 'fixture', onMessage: { addListener(callback) { listener = callback; } } } },
});
after(() => {
  if (previousChrome) Object.defineProperty(globalThis, 'chrome', previousChrome);
  else delete globalThis.chrome;
});

await import('../browser-extension/service-worker.js');

test('forwards a reviewed inquiry with normalised fields and returns its receipt', async t => {
  const request = { companyName: ' Example ', lang: 'en', policyTypes: ['privacy', 'privacy', 'terms'] };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://policywatcher.online/api/policy-inquiries');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.method, 'POST');
    const payload = JSON.parse(options.body);
    assert.deepEqual(payload.policyTypes, ['privacy', 'terms']);
    assert.equal(payload.companyName, 'Example');
    assert.equal(payload.lang, 'en');
    return Response.json({ reference: 'fixture-receipt' }, { status: 201 });
  });
  const result = await new Promise(resolve => {
    assert.equal(listener({ type: 'POLICYWATCHER_QUERY', payload: request }, { id: 'fixture' }, resolve), true);
  });
  assert.equal(result.status, 201);
  assert.equal(result.payload.reference, 'fixture-receipt');
});

test('reports an offline submission and leaves unrelated messages unanswered', async t => {
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', () => { attempts++; throw new Error('Offline'); });
  assert.equal(listener({ type: 'POPUP_OPENED' }, { id: 'fixture' }, () => assert.fail()), false);
  assert.equal(attempts, 0);
  const result = await new Promise(resolve => listener({ type: 'POLICYWATCHER_QUERY', payload: { companyName: 'Sample' } }, { id: 'fixture' }, resolve));
  assert.equal(result.networkError, true);
  assert.equal(result.status, 0);
  assert.equal(attempts, 1);
});

test('rejects invalid clue fields without dispatching a request', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('unexpected network call'); });
  const fixtures = [{}, { companyName: 42 }, { lang: 'other' }, { policyTypes: ['other'] },
    { noticeDate: '2026-02-31' }, { effectiveDate: 'tomorrow' }, { companyName: 'x'.repeat(161) },
    { senderDomain: 'a..example' }, { sourceUrl: 'file:///local' }, { honeypot: 'filled' }];
  for (const patch of fixtures) {
    const payload = Object.keys(patch).length ? { companyName: 'Sample', ...patch } : {};
    const reply = await new Promise(resolve => listener({ type: 'POLICYWATCHER_QUERY', payload }, { id: 'fixture' }, resolve));
    assert.equal(reply.ok, false);
  }
  const extra = await new Promise(resolve => listener({ type: 'POLICYWATCHER_QUERY', payload: { companyName: 'Sample' }, extra: 1 }, { id: 'fixture' }, resolve));
  assert.equal(extra.status, 400);
  assert.equal(fetch.mock.callCount(), 0);
});
