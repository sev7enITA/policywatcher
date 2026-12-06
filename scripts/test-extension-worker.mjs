import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const worker = new URL('../browser-extension/service-worker.js', import.meta.url);
const script = await readFile(worker, 'utf8');

function startWorker(fetch) {
  let listener;
  const chrome = { runtime: { id: 'fixture', onMessage: { addListener(callback) { listener = callback; } } } };
  runInNewContext(script, { chrome, fetch, setTimeout, clearTimeout, AbortController }, { filename: worker.href });
  return listener;
}

test('forwards a reviewed inquiry with normalised fields and returns its receipt', async () => {
  const request = { companyName: ' Example ', lang: 'en', policyTypes: ['privacy', 'privacy', 'terms'] };
  const listener = startWorker(async (url, options) => {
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

test('reports an offline submission and leaves unrelated messages unanswered', async () => {
  let attempts = 0;
  const listener = startWorker(() => { attempts++; throw new Error('Offline'); });
  assert.equal(listener({ type: 'POPUP_OPENED' }, { id: 'fixture' }, () => assert.fail()), false);
  assert.equal(attempts, 0);
  const result = await new Promise(resolve => listener({ type: 'POLICYWATCHER_QUERY', payload: {} }, { id: 'fixture' }, resolve));
  assert.equal(result.networkError, true);
  assert.equal(result.status, 0);
  assert.equal(attempts, 1);
});
