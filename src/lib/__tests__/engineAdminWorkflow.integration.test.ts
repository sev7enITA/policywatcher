import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { GET, POST } from '../../app/api/admin/engine/route';
import { createCatalogFixture, operatorRequest } from './fixtures/migratedCatalog';

let catalog: ReturnType<typeof createCatalogFixture>;
vi.mock('../db', () => ({ get db() { return catalog.client; } }));
beforeAll(() => { catalog = createCatalogFixture(); });
afterAll(async () => { await catalog?.close(); });
afterEach(() => vi.unstubAllEnvs());

it('registers a reviewed source, queues observe-only tasks and replays cancellation without publishing', async () => {
  const path = '/api/admin/engine';
  const inspect = async (query = '') => GET(await operatorRequest(path + query, 'GET'));
  const command = async (body: Record<string, unknown>) => POST(await operatorRequest(path, 'POST', body));
  vi.stubEnv('POLICYWATCHER_ENGINE_V6', '0');
  vi.stubEnv('POLICYWATCHER_HOSTED_PREVIEW', '0');
  vi.stubEnv('POLICYWATCHER_ENGINE_PUBLICATION', '0');
  expect(await (await inspect()).json()).toMatchObject({ enabled: false });
  expect((await command({ action: 'enqueue', mode: 'observe', requestKey: randomUUID() })).status).toBe(409);
  vi.stubEnv('POLICYWATCHER_ENGINE_V6', '1');
  const company = await catalog.client.company.create({ data: {
    slug: 'fixture-publisher', name: 'Test publisher', industry: 'FinTech', website: 'https://catalog.example',
  } });
  // An IP literal makes URL classification deterministic. Queued work has no running worker.
  const sourceUrl = 'https://93.184.216.34/terms';
  const policy = await catalog.client.policy.create({ data: { companyId: company.id, name: 'Terms',
    type: 'terms', jurisdiction: 'EU', url: sourceUrl, currentText: '', currentHash: '' } });
  expect(await (await inspect('?policyId=' + policy.id)).json()).toEqual({ contract: null });
  const contract = {
    schemaVersion: 1, sourceUrl, titleAliases: ['Terms of service'], requiredHeadings: ['Retention'],
    terminalText: 'Contact the publisher.', language: 'en', preferredTransport: 'direct', minimumChars: 200,
    maximumChars: 4000, reviewedExclusions: [], reviewedAt: new Date().toISOString(), reviewNote: 'Verified the official source boundary',
  };
  const saved = await command({ action: 'contract', policyId: policy.id, contract });
  expect(await saved.json()).toMatchObject({ contractHash: expect.stringMatching(/^[0-9a-f]{64}$/) });
  expect(await (await inspect('?policyId=' + policy.id)).json()).toMatchObject({ contract: { sourceUrl, titleAliases: ['Terms of service'] } });
  const enqueue = { action: 'enqueue', mode: 'observe', limit: 1, notifications: false, requestKey: randomUUID() };
  expect((await command({ ...enqueue, mode: 'publish' })).status).toBe(409);
  const started = await command(enqueue);
  expect(started.status).toBe(202);
  const { run } = await started.json();
  expect(await (await command(enqueue)).json()).toMatchObject({ run: { id: run.id, notificationMode: 'silent' } });
  expect((await (await inspect()).json()).runs).toContainEqual(expect.objectContaining({ id: run.id }));
  const cancel = { action: 'cancel', runId: run.id, note: 'Operator ended the fixture run.' };
  expect(await (await command(cancel)).json()).toMatchObject({ status: 'cancelled' });
  expect(await (await command(cancel)).json()).toMatchObject({ status: 'cancelled' });
  expect(await catalog.client.engineOutbox.count()).toBe(0);
  expect(await catalog.client.policyChange.count()).toBe(0);
});
