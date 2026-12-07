import { createHash, randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { GET, POST } from '../../app/api/cron/check-all/route';
import { scrapePolicyText } from '../scraper';
import { createCatalogFixture } from './fixtures/migratedCatalog';

let catalog: ReturnType<typeof createCatalogFixture>;
vi.mock('../scraper', async original => ({ ...await original<typeof import('../scraper')>(), scrapePolicyText: vi.fn() }));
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
  vi.mocked(scrapePolicyText).mockReset();
  vi.stubEnv('POLICYWATCHER_SCRAPING_SHADOW_CONFIG', '');
  vi.stubEnv('POLICYWATCHER_EXTRACTION_GUARD', '0');
  vi.stubEnv('GEMINI_API_KEY', '');
  vi.stubEnv('ALLOW_DEMO_AI_FALLBACK', 'true');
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
  const busy = await catalog.client.scanRun.create({ data: { status: 'running', leaseKey: 'policy-scan', leaseExpiresAt: new Date(Date.now() + 60_000) } });
  expect((await POST(request('POST'))).status).toBe(409);
  await catalog.client.scanRun.delete({ where: { id: busy.id } });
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

it('establishes migrated, seeded and previously unverified baselines before publishing one confirmed change per policy', async () => {
  const db = catalog.client;
  const slug = 'source-lifecycle';
  const company = await db.company.create({ data: { slug, name: 'Source lifecycle', industry: 'Technology', website: 'https://company.example' } });
  const sha = (text: string) => createHash('sha256').update(text).digest('hex');
  const previous = 'Earlier retention policy. '.repeat(30);
  let current = 'We keep a limited access history. '.repeat(30);
  const revisions = [
    { type: 'privacy', url: 'https://privacy.example/policy', migration: true, seeded: false },
    { type: 'terms', url: 'https://terms.example/policy', migration: false, seeded: true },
    { type: 'cookies', url: 'https://cookies.example/policy', migration: false, seeded: false },
  ];
  for (const revision of revisions) {
    await db.policy.create({ data: { companyId: company.id, name: revision.type, type: revision.type, url: revision.url,
      jurisdiction: 'EU', sourceMigrationPending: revision.migration, ingestionMethod: revision.seeded ? 'Seeded' : 'Direct scrape',
      currentText: previous, currentHash: sha(previous), snapshots: { create: {
        version: 1, text: previous, hash: sha(previous), publicEvidence: revision.migration,
      } } } });
  }
  vi.mocked(scrapePolicyText).mockImplementation(async url => ({
    status: 'ok', source: 'direct', reason: 'Captured', finalUrl: url, attempts: 1, httpStatus: 200, text: current, hash: sha(current),
  }));
  const scan = async () => {
    const reply = await POST(request('POST', true, { companySlug: slug, notificationMode: 'silent' }));
    expect(reply.status).toBe(200);
    return reply.json();
  };
  expect(await scan()).toMatchObject({ checked: 3, changed: 0, rebaselined: 3, errors: 0 });
  for (const policy of await db.policy.findMany({ where: { companyId: company.id }, include: { snapshots: true } })) {
    expect(policy).toMatchObject({ sourceMigrationPending: false, currentHash: sha(current) });
    expect(policy.snapshots.filter(record => record.publicEvidence).map(record => record.text)).toContain(current);
  }
  expect(await db.policyChange.count()).toBe(0);
  expect(await scan()).toMatchObject({ checked: 3, changed: 0, confirmationPending: 0, errors: 0 });
  current = 'We now retain access records for one year and provide a new removal form. '.repeat(30);
  expect(await scan()).toMatchObject({ checked: 3, changed: 0, confirmationPending: 3, errors: 0 });
  expect(await db.policyChange.count()).toBe(0);
  expect(await scan()).toMatchObject({ checked: 3, changed: 3, confirmationPending: 0, errors: 0 });
  expect(await db.policyChange.count({ where: { publicEvidence: true, newSnapshot: { hash: sha(current) } } })).toBe(3);
  expect(await db.policy.count({ where: { companyId: company.id, currentHash: sha(current) } })).toBe(3);
  expect(scrapePolicyText).toHaveBeenCalledTimes(12);
});

it('recovers a failed source with invalid historical policy references and keeps unrelated operator data readable', async () => {
  const { buildAcquisitionKey } = await import('../sourceReliability');
  const { GET: readRemediation } = await import('../../app/api/admin/source-reliability/route');
  const { operatorRequest } = await import('./fixtures/migratedCatalog');
  const db = catalog.client;
  const url = 'https://restored.example/privacy';
  const retrievalKey = buildAcquisitionKey(url);
  const slug = 'restored-source';
  const text = 'Privacy statement about optional records. '.repeat(20);
  const hash = createHash('sha256').update(text).digest('hex');
  const company = await db.company.create({ data: { name: 'Restored source', slug, industry: 'Technology', website: url } });
  const policy = await db.policy.create({ data: { companyId: company.id, type: 'privacy', jurisdiction: 'EU',
    name: 'Privacy', url, currentHash: hash, currentText: text, snapshots: { create: { text, hash, version: 1, publicEvidence: true } } } });
  const issue = await db.sourceRemediationIssue.create({ data: { sourceUrl: url, retrievalKey, status: 'Open',
    reasonCode: 'source_unavailable', consecutiveFailures: 2, totalFailures: 2, affectedPolicyIdsJson: '{"legacy":true}' } });
  const read = async () => {
    const response = await readRemediation(await operatorRequest('/api/admin/source-reliability', 'GET'));
    expect(response.status).toBe(200);
    return response.json();
  };
  expect((await read()).remediationIssues).toContainEqual(expect.objectContaining({ id: issue.id, affectedPolicies: [] }));
  vi.mocked(scrapePolicyText).mockResolvedValue({ status: 'ok', source: 'direct', reason: 'Captured', finalUrl: url,
    attempts: 1, httpStatus: 200, text, hash });
  const scan = await POST(request('POST', true, { companySlug: slug, notificationMode: 'silent' }));
  expect(await scan.json()).toMatchObject({ checked: 1, errors: 0, changed: 0 });
  expect(await db.sourceRemediationIssue.findUniqueOrThrow({ where: { id: issue.id } }))
    .toMatchObject({ status: 'Recovered', recoveredAt: expect.any(Date), consecutiveFailures: 0, affectedPolicyIdsJson: JSON.stringify([policy.id]) });
  expect((await read()).remediationIssues).toContainEqual(expect.objectContaining({ id: issue.id, affectedPolicies: [expect.objectContaining({ id: policy.id })] }));
});

it('accepts a parallel operator baseline as unchanged only after the resulting digest matches', async () => {
  const { establishSourceMigrationBaseline, replaceSeededPolicyBaseline } = await import('../policyBaseline');
  const db = catalog.client;
  const slug = 'overlapping-baselines';
  const company = await db.company.create({ data: { name: 'Overlapping baselines', slug, industry: 'Technology', website: 'https://baseline.example' } });
  const sha = (text: string) => createHash('sha256').update(text).digest('hex');
  const sources = new Map<string, { id: string; seeded: boolean; matching: boolean }>();
  for (const [label, seeded, matching] of [['seeded', true, true], ['migrated', false, true], ['different', false, false]] as const) {
    const url = 'https://' + label + '.example/terms';
    const policy = await db.policy.create({ data: { companyId: company.id, name: label, url, type: 'terms', jurisdiction: 'EU',
      currentText: 'Initial version', currentHash: sha('Initial version'), ingestionMethod: seeded ? 'Seeded' : 'Direct scrape', sourceMigrationPending: !seeded } });
    sources.set(url, { id: policy.id, seeded, matching });
  }
  const text = 'The official retention period is six months. '.repeat(24);
  vi.mocked(scrapePolicyText).mockImplementation(async url => {
    const selected = sources.get(url)!;
    const concurrentText = selected.matching ? text : 'An independently observed version.';
    const params = { policyId: selected.id, text: concurrentText, hash: sha(concurrentText), checkedAt: new Date(),
      ingestionMethod: 'Direct scrape', source: 'direct', httpStatus: 200, finalUrl: url, requestedUrl: url, sourceUrl: url };
    await db.$transaction(async tx => {
      if (selected.seeded) await replaceSeededPolicyBaseline(tx, params);
      else await establishSourceMigrationBaseline(tx, params);
    });
    return { status: 'ok', source: 'direct', reason: 'Captured', finalUrl: url, attempts: 1, httpStatus: 200, text, hash: sha(text) };
  });
  const response = await POST(request('POST', true, { companySlug: slug, notificationMode: 'silent' }));
  const result = await response.json();
  expect(result).toMatchObject({ checked: 3, changed: 0, rebaselined: 0, errors: 1 });
  expect(result.details.map((item: { status: string }) => item.status).sort()).toEqual(['error', 'unchanged', 'unchanged']);
  for (const source of sources.values()) {
    expect(await db.policySnapshot.count({ where: { policyId: source.id } })).toBe(1);
    expect(await db.policyChange.count({ where: { policyId: source.id } })).toBe(0);
  }
});

it('links a repeated historical archive observation to each affected policy without promoting it as current', async () => {
  const db = catalog.client;
  const slug = 'archive-tracking';
  const url = 'https://archive.example/policies';
  const company = await db.company.create({ data: { name: 'Historical evidence', slug, industry: 'Technology', website: url } });
  const ids = [];
  for (const type of ['privacy', 'terms']) {
    const policy = await db.policy.create({ data: { companyId: company.id, type, name: type, url, jurisdiction: 'EU', currentText: '', currentHash: '' } });
    ids.push(policy.id);
  }
  const capturedAt = '2024-01-02T03:04:05.000Z';
  vi.mocked(scrapePolicyText).mockResolvedValue({ status: 'unavailable', text: '', hash: '', source: 'none', reason: 'stale_archive',
    finalUrl: url, attempts: 1, httpStatus: 404, historicalReference: { source: 'wayback', referenceUrl: url, capturedAt } });
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await POST(request('POST', true, { companySlug: slug, notificationMode: 'silent' }));
    expect(await result.json()).toMatchObject({ checked: 2, unavailable: 2, changed: 0, errors: 0,
      retrievalMetrics: { uniqueSources: 1, deduplicatedRetrievals: 1 } });
  }
  const references = await db.historicalSourceReference.findMany({ where: { policyId: { in: ids } } });
  expect(references).toHaveLength(2);
  for (const item of references) expect(item).toMatchObject({ capturedAt: new Date(capturedAt), eligibleForChangeDetection: false });
  expect(await db.policySnapshot.count({ where: { policyId: { in: ids } } })).toBe(0);
  expect(scrapePolicyText).toHaveBeenCalledTimes(2);
});
