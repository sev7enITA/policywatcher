import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { GET, POST } from '../../app/api/admin/source-onboarding/route';
import { PATCH } from '../../app/api/admin/source-onboarding/[itemId]/route';
import { createCatalogFixture, operatorRequest } from './fixtures/migratedCatalog';

let catalog: ReturnType<typeof createCatalogFixture>;
vi.mock('../db', () => ({ get db() { return catalog.client; } }));
beforeAll(() => { catalog = createCatalogFixture(); });
afterAll(async () => { await catalog?.close(); });
afterEach(() => vi.unstubAllEnvs());

it('registers a batch, reviews sources independently and keeps the initial inventory private', async () => {
  const path = '/api/admin/source-onboarding';
  const text = [
    'companyName,companySlug,industry,website,policyName,policyType,policyUrl,jurisdiction',
    'Demo,demo,FinTech,https://demo.example,Privacy Policy,privacy,https://demo.example/privacy,EU',
    'Demo,demo,FinTech,https://demo.example,Terms of Service,terms,https://demo.example/terms,EU',
  ].join('\n');
  const response = await POST(await operatorRequest(path, 'POST', { label: 'Operator review', text }));
  expect(response.status).toBe(201);
  const { batch } = await response.json();
  expect(batch).toMatchObject({ label: 'Operator review', totalItems: 2 });
  const items = await catalog.client.sourceOnboardingItem.findMany({ where: { batchId: batch.id }, orderBy: { policyUrl: 'asc' } });
  expect(items.map(item => item.stage)).toEqual(['Proposed', 'Proposed']);
  expect(await catalog.client.policy.count()).toBe(0);
  const change = async (itemId: string, action: string) => PATCH(
    await operatorRequest(path + '/' + itemId, 'PATCH', { action, note: 'Checked the official publishing source' }),
    { params: Promise.resolve({ itemId }) },
  );
  expect((await change(items[0].id, 'publish')).status).toBe(409);
  expect((await change(items[0].id, 'start-review')).status).toBe(200);
  expect((await change(items[0].id, 'approve-source')).status).toBe(200);
  expect((await change(items[1].id, 'start-review')).status).toBe(200);
  expect((await change(items[1].id, 'reject-source')).status).toBe(200);
  const updated = await (await GET(await operatorRequest(path + '?batchId=' + batch.id, 'GET'))).json();
  expect(updated.batch.items.map((item: { stage: string }) => item.stage).sort()).toEqual(['BaselinePending', 'Rejected']);
  expect(await catalog.client.policy.count()).toBe(1);
  expect(await catalog.client.policySnapshot.count({ where: { publicEvidence: true } })).toBe(0);
  expect(await catalog.client.adminReviewLog.count({ where: { targetId: items[0].id } })).toBeGreaterThanOrEqual(2);
  expect((await change(items[1].id, 'approve-source')).status).toBe(409);
});
