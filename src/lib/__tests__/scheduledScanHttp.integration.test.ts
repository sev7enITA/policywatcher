import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { GET, POST } from '../../app/api/cron/check-all/route';
import { createCatalogFixture } from './fixtures/migratedCatalog';

let catalog: ReturnType<typeof createCatalogFixture>;
vi.mock('../db', () => ({ get db() { return catalog.client; } }));
const secret = randomUUID();
const endpoint = 'https://catalog.example/api/cron/check-all';
function request(method: 'GET' | 'POST', authorized = true, body?: object, key?: string) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (authorized) headers.set('Authorization', 'Bearer ' + secret);
  if (key) headers.set('Idempotency-Key', key);
  return new NextRequest(endpoint, { method, headers, body: body && JSON.stringify(body) });
}

beforeAll(() => { catalog = createCatalogFixture(); });
afterAll(async () => { await catalog?.close(); });
beforeEach(() => {
  vi.stubEnv('API_SECRET', secret);
  vi.stubEnv('POLICYWATCHER_HOSTED_PREVIEW', '0');
  vi.stubEnv('POLICYWATCHER_SCANS_PAUSED', '0');
  vi.stubEnv('POLICYWATCHER_ENGINE_V6', '0');
});
afterEach(() => vi.unstubAllEnvs());

it('advertises supported notification modes to authorized schedulers and rejects unavailable execution modes', async () => {
  expect((await GET(request('GET', false))).status).toBe(401);
  expect((await POST(request('POST', false))).status).toBe(401);
  const capabilities = await GET(request('GET'));
  expect(await capabilities.json()).toMatchObject({ contract: 'scan-notifications-v1', notificationModes: ['silent', 'subscribers'] });
  expect(capabilities.headers.get('cache-control')).toBe('no-store');
  vi.stubEnv('POLICYWATCHER_SCANS_PAUSED', '1');
  expect((await POST(request('POST'))).status).toBe(503);
  vi.stubEnv('POLICYWATCHER_HOSTED_PREVIEW', '1');
  expect((await POST(request('POST'))).status).toBe(409);
  expect(await catalog.client.scanRun.count()).toBe(0);
});

it('completes a silent empty scan and refuses a competing scheduler while its lease is active', async () => {
  expect((await POST(request('POST', true, { notificationMode: 'silnet' }))).status).toBe(400);
  const result = await POST(request('POST', true, { notificationMode: 'silent' }));
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({ checked: 0, changed: 0, errors: 0 });
  expect(await catalog.client.scanRun.findFirstOrThrow()).toMatchObject({ status: 'completed', leaseKey: null });
  await catalog.client.scanRun.create({ data: { status: 'running', leaseKey: 'policy-scan', leaseExpiresAt: new Date(Date.now() + 60_000) } });
  expect((await POST(request('POST'))).status).toBe(409);
});

it('enqueues a durable scheduled run, deduplicates replayed request IDs and preserves its publication settings', async () => {
  vi.stubEnv('POLICYWATCHER_ENGINE_V6', '1');
  vi.stubEnv('POLICYWATCHER_ENGINE_PUBLICATION', '0');
  vi.stubEnv('POLICYWATCHER_ENGINE_CHANNELS', '0');
  const key = randomUUID();
  const options = { companySlug: 'scheduled-cohort', notificationMode: 'silent' };
  const submit = () => POST(request('POST', true, options, key));
  const first = await submit();
  expect(first.status).toBe(202);
  const receipt = await first.json();
  expect(receipt).toMatchObject({ accepted: true, statusUrl: '/api/admin/engine' });
  expect(await (await submit()).json()).toEqual(receipt);
  expect(await catalog.client.engineRun.findUniqueOrThrow({ where: { id: receipt.runId } }))
    .toMatchObject({ requestKey: key, mode: 'observe', requestedBy: 'scheduler', notificationMode: 'silent' });
  expect(await catalog.client.engineRun.count()).toBe(1);
});
