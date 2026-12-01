import { createHash } from 'node:crypto';
import { beforeAll, beforeEach, afterAll, describe, it, expect, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { parseChannelRequest, experimentalChannelsAvailable, channelImplementationHash } from '../scanChannels';
import { reviewedFixture } from './fixtures/independentCoverage';
import { coverageInventoryDigest, coverageScopeId, observedCoverageUnits, observedCoverageSequenceDigest } from '../engine/coverage';
import { digest, structureDocument, type SourceContract } from '../engine/document';
import type { CaptureBody } from '../engine/acquisition';

mkdirSync(resolve('output/engine-channels'), { recursive: true });
const dir = mkdtempSync(resolve('output/engine-channels/test-'));
const url = `file:${join(dir, 'test.db')}`;
const database = new PrismaClient({ datasources: { db: { url } } });
let role = 'admin';
let stableGate: Promise<void> | null = null;
let api: typeof import('../../app/api/admin/cron-status/route');
let store: typeof import('../engine/store');
let pipeline: typeof import('../engine/pipeline');
let acquisition: typeof import('../engine/acquisition');
let comparison: typeof import('../engine/comparison');
const source = 'https://example.com/privacy';
const paragraph = 'We collect account information to provide our services. We retain your records for thirty days and explain the rights available to all customers. ';
const terminal = 'Contact our privacy team for questions about this policy.';
const html = `<html lang="en"><main><h1>Privacy Policy</h1><h2>Data use</h2><p>${paragraph.repeat(12)}</p><button aria-controls="detail" aria-expanded="false">More information</button><section id="detail" aria-hidden="true"><p>We never sell medical records.</p></section><h2>Contact</h2><p>${terminal}</p></main></html>`;
const contract: SourceContract = { schemaVersion: 1, sourceUrl: source, titleAliases: ['Privacy Policy'], requiredHeadings: ['Data use', 'Contact'], terminalText: terminal, language: 'en', minimumChars: 100, maximumChars: 500000, preferredTransport: 'direct', reviewedAt: '2026-11-01T00:00:00.000Z', reviewNote: 'Reviewed the entire synthetic source for isolated channel tests.' };
const request = (body: Record<string, unknown>) => new NextRequest('http://localhost:3013/api/admin/cron-status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const get = (suffix = '') => new NextRequest(`http://localhost:3013/api/admin/cron-status${suffix}`);
async function seed(slug = 'fixture') {
  const body = acquisition.extractEngineBody(html, source, undefined, contract);
  const company = await database.company.create({ data: { name: `Channel test ${slug}`, slug, website: 'https://example.com', industry: 'Technology' } });
  const policy = await database.policy.create({ data: { companyId: company.id, name: 'Synthetic privacy policy', type: 'privacy', url: source, currentText: body.document.text, currentHash: body.document.hash, lastCheckDate: new Date(0), lastSuccessfulCheckDate: new Date(0), ingestionMethod: 'Direct Scrape', snapshots: { create: { version: 1, text: body.document.text, hash: body.document.hash, publicEvidence: true } } } });
  const contractJson = JSON.stringify(contract);
  await database.engineSourceContract.create({ data: { policyId: policy.id, contractJson, contractHash: digest(contractJson), reviewedBy: 'synthetic-test' } });
  return { policy, body };
}
async function drain(body: CaptureBody) {
  const analyze = vi.fn(async () => { throw new Error('model_must_not_run_for_unchanged'); });
  const acquire = vi.fn(async () => ({ artifactId: await store.putArtifact(body), observedAt: new Date().toISOString(), source: 'direct', httpStatus: 200, finalUrl: source, notModified: false, eligible: true, reasons: [], diagnostics: [] }));
  for (let i = 0; i < 8; i++) if (!await pipeline.workerStep({ acquire, analysis: { analyze, verify: analyze } })) break;
  expect(analyze).not.toHaveBeenCalled();
  return acquire;
}
async function settleStable() {
  for (let i = 0; api.cronState.isRunning && i < 200; i++) await new Promise(resolve => setTimeout(resolve, 10));
  expect(api.cronState.isRunning).toBe(false);
}
beforeAll(async () => {
  execFileSync(process.execPath, ['scripts/hostinger-init-db.mjs'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  vi.doMock('../db', () => ({ db: database }));
  vi.doMock('../adminAuth', () => ({ getSession: () => ({ valid: role !== 'none', role }) }));
  vi.doMock('../scraper', async importOriginal => ({ ...await importOriginal<typeof import('../scraper')>(),
    scrapePolicyText: async () => { if (stableGate) await stableGate; throw new Error('unexpected_live_network_in_channel_test'); } }));
  api = await import('../../app/api/admin/cron-status/route'); store = await import('../engine/store');
  pipeline = await import('../engine/pipeline'); acquisition = await import('../engine/acquisition'); comparison = await import('../engine/comparison');
});
beforeEach(async () => {
  vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('DATABASE_URL', url); vi.stubEnv('POLICYWATCHER_ENGINE_CHANNELS', '1');
  vi.stubEnv('POLICYWATCHER_ENGINE_V6', '1'); vi.stubEnv('POLICYWATCHER_ENGINE_PUBLICATION', '0'); vi.stubEnv('POLICYWATCHER_ENGINE_NOTIFICATIONS', '0'); vi.stubEnv('POLICYWATCHER_SCANS_PAUSED', '0');
  role = 'admin'; await database.engineRun.deleteMany(); await database.engineReview.deleteMany(); await database.engineOutbox.deleteMany();
  await database.enginePolicyState.deleteMany(); await database.engineSourceContract.deleteMany(); await database.engineOrigin.deleteMany();
  await database.engineHttpCache.deleteMany(); await database.engineArtifact.deleteMany(); await database.company.deleteMany(); await database.scanRun.deleteMany();
  api.cronState.isRunning = false; api.cronState.requestKey = null; api.cronState.lastError = null;
});
afterAll(async () => { await settleStable(); await database.$disconnect(); vi.unstubAllEnvs(); rmSync(dir, { recursive: true, force: true }); });

describe('manual stable and experimental channel boundary', () => {
  it('defaults to stable, validates explicit scope, and rejects publication/notification overrides', () => {
    expect(parseChannelRequest({})).toMatchObject({ channel: 'stable', limit: 5 });
    for (const body of [{ channel: 'previeww' }, { limit: 501 }, { limit: 0.5 }, { limit: '5' }, { mode: 'publish' }, { notificationMode: 'subscribers' }, { companySlug: '../other' }]) expect(() => parseChannelRequest(body)).toThrow();
  });
  it('requires a real isolated database, disabled side effects and a non-production environment', () => {
    expect(experimentalChannelsAvailable()).toBe(true); expect(channelImplementationHash()).toMatch(/^[a-f0-9]{64}$/);
    vi.stubEnv('POLICYWATCHER_ENGINE_PUBLICATION', '1'); expect(experimentalChannelsAvailable()).toBe(false);
    vi.stubEnv('POLICYWATCHER_ENGINE_PUBLICATION', '0'); vi.stubEnv('NODE_ENV', 'production'); expect(experimentalChannelsAvailable()).toBe(false);
    vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('DATABASE_URL', 'file:/tmp/not-a-channel-copy.db'); expect(experimentalChannelsAvailable()).toBe(false);
    const external = resolve('output/scan-channel-external-test.db'); writeFileSync(external, '');
    try { symlinkSync(external, join(dir, 'link.db')); vi.stubEnv('DATABASE_URL', `file:${join(dir, 'link.db')}`); expect(experimentalChannelsAvailable()).toBe(false); }
    finally { rmSync(external); }
  });
  it('rejects anonymous and auditor reads and writes before creating work', async () => {
    for (const value of ['none', 'auditor']) { role = value; expect((await api.POST(request({ channel: 'preview' }))).status).toBe(403); expect((await api.GET(get())).status).toBe(403); }
    expect(await database.engineRun.count()).toBe(0); expect(await database.scanRun.count()).toBe(0);
  });
  it('never silently falls back to stable when preview is unavailable', async () => {
    vi.stubEnv('POLICYWATCHER_ENGINE_CHANNELS', '0');
    expect((await api.POST(request({ channel: 'preview' }))).status).toBe(409);
    expect(await database.scanRun.count()).toBe(0); expect(await database.engineRun.count()).toBe(0);
  });
  it('runs explicit Stable despite preview enablement, remains silent and replays its request once', async () => {
    const body = { channel: 'stable', requestKey: 'stable-test-0001', limit: 1 };
    expect((await api.POST(request(body))).status).toBe(200); await settleStable();
    const stored = await database.scanRun.findUniqueOrThrow({ where: { id: 'stable:stable-test-0001' } });
    expect(stored.status).toBe('completed'); expect(JSON.parse(stored.optionsJson!)).toMatchObject({ channel: 'stable', notificationMode: 'silent' });
    expect((await api.POST(request(body))).status).toBe(200); expect(await database.scanRun.count()).toBe(1);
    expect((await api.POST(request({ ...body, limit: 2 }))).status).toBe(409);
    expect(await database.engineRun.count()).toBe(0);
  });
  it('pins company scope and channel, returns the same durable preview run on retries', async () => {
    const a = await seed('company-a'); await seed('company-b');
    const body = { channel: 'preview', requestKey: 'preview-test-0001', limit: 1, companySlug: 'company-a' };
    const response = await api.POST(request(body)); expect(response.status).toBe(202); const accepted = await response.json();
    expect((await (await api.POST(request(body))).json()).runId).toBe(accepted.runId);
    expect((await api.POST(request({ ...body, channel: 'compare' }))).status).toBe(409);
    const run = await database.engineRun.findUniqueOrThrow({ where: { id: accepted.runId }, include: { tasks: true } });
    expect(run.mode).toBe('observe'); expect(run.notificationMode).toBe('silent');
    expect(run.tasks.filter(t => t.kind === 'policy').map(t => t.policyId)).toEqual([a.policy.id]);
    expect(JSON.parse(run.channelMetadataJson!)).toMatchObject({ channel: 'preview', companySlug: 'company-a' });
    expect(await database.engineRun.count()).toBe(1);
  });
  it('prevents both directions of concurrent stable and preview scans', async () => {
    await seed(); const accepted = await (await api.POST(request({ channel: 'preview' }))).json();
    expect((await api.POST(request({ channel: 'stable' }))).status).toBe(409); expect(await database.scanRun.count()).toBe(0);
    await store.cancelRun(accepted.runId, 'Synthetic test cancels work before testing the reverse direction.', 'test');
    await database.scanRun.create({ data: { status: 'running', leaseKey: 'policy-scan', leaseExpiresAt: new Date(Date.now() + 60000) } });
    const blocked = await api.POST(request({ channel: 'compare' })); expect(blocked.status).toBe(409); expect((await blocked.json()).error).toBe('stable_scan_active');
  });
  it('keeps expired stable leases held with an explicit recovery reason', async () => {
    await database.scanRun.create({ data: { status: 'running', leaseKey: 'policy-scan', leaseExpiresAt: new Date(0) } });
    const response = await api.POST(request({ channel: 'preview' }));
    expect(response.status).toBe(409); expect((await response.json()).error).toBe('stable_scan_recovery_required');
    expect(await database.engineRun.count()).toBe(0);
  });
  it('serializes simultaneous stable and preview starts in the supported SQLite workspace', async () => {
    await seed();
    for (let iteration = 0; iteration < 12; iteration++) {
      let release = () => {}; stableGate = new Promise<void>(resolve => { release = resolve; });
      try {
        await Promise.all([api.POST(request({ channel: 'stable', requestKey: `race-stable-${iteration}`, limit: 1 })),
          api.POST(request({ channel: 'preview', requestKey: `race-preview-${iteration}`, limit: 1 }))]);
        // Let the fire-and-forget stable dispatcher acquire its durable lease.
        await new Promise(resolve => setTimeout(resolve, 25));
        const activeStable = await database.scanRun.count({ where: { status: 'running' } });
        const activePreview = await database.engineRun.count({ where: { status: { in: ['queued', 'running'] } } });
        expect(activeStable + activePreview).toBe(1);
      } finally { release(); stableGate = null; await settleStable(); }
      await database.engineRun.deleteMany(); await database.scanRun.deleteMany();
    }
  });
  it('keeps frozen reports readable after new preview execution is disabled', async () => {
    const { body } = await seed(); const accepted = await (await api.POST(request({ channel: 'compare', limit: 1 }))).json();
    await drain(body); vi.stubEnv('POLICYWATCHER_ENGINE_CHANNELS', '0');
    expect((await api.POST(request({ channel: 'preview' }))).status).toBe(409);
    expect((await api.GET(get(`?channelRunId=${accepted.runId}`))).status).toBe(200);
    expect((await (await api.GET(get())).json()).channelRuns).toHaveLength(1);
  });
  it('compares one capture without changing official evidence or invoking AI', async () => {
    const { policy, body } = await seed(); const before = await database.policy.findUniqueOrThrow({ where: { id: policy.id } });
    const accepted = await (await api.POST(request({ channel: 'compare', limit: 1 }))).json();
    const acquire = await drain(body); expect(acquire).toHaveBeenCalledTimes(1);
    const response = await api.GET(get(`?channelRunId=${accepted.runId}`)); expect(response.headers.get('cache-control')).toBe('private, no-store');
    const report = await response.json(); expect(report.status).toBe('completed'); expect(report.rows[0].outcome).toBe('unchanged');
    expect(report.rows[0].comparison).toMatchObject({ captureInputHash: digest(html), identicalText: false, modelComparisonPerformed: false, acquisitionComparisonPerformed: false, completenessQualified: false });
    expect(report.ontology.claimGroups).toEqual([]);
    expect(report.ontology).toMatchObject({ authority: 'advisory', evaluation: 'report_time' });
    expect(report.rows[0].ontology.checks).toMatchObject([
      { rule: 'source-contract', decision: 'allow' },
      { rule: 'parent-inventory', decision: 'hold', unmet: ['artifact-recorded', 'inventory-matched'] },
    ]);
    expect(report.rows[0].comparison.preview.chars).toBeGreaterThan(report.rows[0].comparison.stable.chars);
    expect(report.rows[0].comparison.differences.some((part: { text: string }) => part.text.includes('never sell medical'))).toBe(true);
    expect(await database.policy.findUniqueOrThrow({ where: { id: policy.id } })).toEqual(before);
    expect(await database.policyChange.count()).toBe(0); expect(await database.policySnapshot.count()).toBe(1); expect(await database.engineOutbox.count()).toBe(0); expect(await database.policyCheckLog.count()).toBe(0);
  });
  it('preserves missing captures as unavailable comparisons, never as agreement', async () => {
    await seed(); await database.engineSourceContract.deleteMany();
    const accepted = await (await api.POST(request({ channel: 'compare', limit: 1 }))).json();
    for (let i = 0; i < 5; i++) if (!await pipeline.workerStep()) break;
    const report = await (await api.GET(get(`?channelRunId=${accepted.runId}`))).json();
    expect(report.rows[0].ontology.checks).toMatchObject([
      { rule: 'source-contract', decision: 'hold', unmet: ['contract-recorded'] },
      { rule: 'parent-inventory', decision: 'hold', unmet: ['contract-recorded', 'artifact-recorded', 'inventory-matched'] },
    ]);
    expect(report.rows[0].comparison).toBeNull(); expect(report.rows[0].reasons).toContain('source_contract_missing');
    expect(await database.policyChange.count()).toBe(0);
  });
  it('verifies retained entity bytes through the private report and rejects modified and missing payloads', async () => {
    const { body } = await seed();
    const entity = Buffer.from([0xef, 0xbb, 0xbf, 0x61, 0xff]);
    body.entity = { artifactId: await store.putArtifact(entity.toString('base64')), sha256: digest('different bytes') };
    const run = await (await api.POST(request({ channel: 'preview', limit: 1 }))).json();
    await drain(body);
    const getReport = async () => (await api.GET(get(`?channelRunId=${run.runId}`))).json();
    expect((await getReport()).rows[0].ontology.integrity.status).toBe('entity_hash_mismatch');

    const fetch = await database.engineTask.findFirstOrThrow({ where: { runId: run.runId, kind: 'fetch' } });
    body.entity.sha256 = createHash('sha256').update(entity).digest('hex');
    const artifactId = await store.putArtifact(body);
    await database.engineTask.update({ where: { id: fetch.id }, data: { resultJson: JSON.stringify({
      ...JSON.parse(fetch.resultJson!), artifactId,
    }) } });
    const verified = (await getReport()).rows[0].ontology;
    expect(verified.integrity).toMatchObject({ status: 'verified', byteCount: entity.length, sha256: body.entity.sha256 });
    expect(JSON.stringify(verified)).not.toContain(entity.toString('base64'));
    await database.engineArtifact.delete({ where: { id: body.entity.artifactId } });
    expect((await getReport()).rows[0].ontology).toMatchObject({
      integrity: { status: 'entity_artifact_unavailable' }, checks: [{ decision: 'allow' }, { decision: 'hold' }],
    });
    await database.engineArtifact.update({ where: { id: artifactId }, data: { byteCount: 1 } });
    expect((await getReport()).rows[0].ontology.integrity.status).toBe('artifact_integrity_failure');
  });
  it('groups retained claims only for the requested run and retains the verifier verdict', async () => {
    const { policy, body } = await seed();
    const run = await (await api.POST(request({ channel: 'preview', limit: 1 }))).json();
    await drain(body);
    const task = await database.engineTask.findFirstOrThrow({ where: { runId: run.runId, kind: 'policy' } });
    const data = { claimKey: 'one', ordinal: 0, policyId: policy.id, operation: 'modified', category: 'content',
      textEn: 'Private analysis', textIt: 'Analisi privata', impact: 3, deltaIdsJson: '[]', analystModel: 'fixture',
      promptVersion: 'fixture', analysisOutputHash: digest('fixture'), verifierVerdict: 'unsupported' };
    await database.engineClaim.createMany({ data: [task.id, 'unrelated-task'].map(taskId => ({ ...data, taskId })) });
    try {
      const report = await (await api.GET(get(`?channelRunId=${run.runId}`))).json();
      expect(report.ontology.claimGroups).toHaveLength(1);
      expect(report.ontology.claimGroups[0]).toMatchObject({ count: 1, verifierVerdict: 'unsupported',
        concepts: { operation: { label: 'Modification' }, interpretation: { label: 'Inferred interpretation' } } });
      expect(JSON.stringify(report.ontology)).not.toContain('Private analysis');
    } finally {
      await database.engineClaim.deleteMany({ where: { policyId: policy.id } });
    }
  });
  it('holds a queued preview when its model configuration changes instead of using a new identity', async () => {
    const { body } = await seed(); await api.POST(request({ channel: 'preview', limit: 1 }));
    vi.stubEnv('POLICYWATCHER_ENGINE_ANALYST_MODEL', 'changed-after-enqueue'); const acquire = await drain(body);
    expect(acquire).not.toHaveBeenCalled(); expect(await database.engineTask.count({ where: { lastError: 'channel_context_changed' } })).toBe(2);
    expect(await database.policyChange.count()).toBe(0);
    vi.unstubAllEnvs();
  });
  it('reports matching extraction deterministically without treating matching text as complete evidence', () => {
    const body = acquisition.extractEngineBody(`<html lang="en"><main><h1>Privacy Policy</h1><h2>Data use</h2><p>${paragraph.repeat(12)}</p><h2>Contact</h2><p>${terminal}</p></main></html>`, source, undefined, contract);
    const input = { mode: 'observe' as const, sourceUrl: source, scopeHash: 'scope', profileHash: 'profile', contractHash: null, contract, forceFresh: true, baselineHash: 'baseline', origin: 'https://example.com' };
    const observed = { artifactId: 'frozen', observedAt: '2026-11-01T12:00:00Z', source: 'direct', httpStatus: 200, finalUrl: source, eligible: true, notModified: false, reasons: [], diagnostics: [] };
    const a = comparison.compareCapturedExtraction(body, input, observed), b = comparison.compareCapturedExtraction(body, input, observed);
    expect(a.identicalText).toBe(true); expect(a.completenessQualified).toBe(false); expect(a.captureInputHash).toBe(b.captureInputHash); expect(a.stable.textHash).toBe(b.stable.textHash); expect(a.preview.textHash).toBe(b.preview.textHash);
  });
});


describe('public Engine 6 scheduler and administrator routing', () => {
  it('uses one durable observe/silent run, replays by scope, checks the worker and fences rollback', async () => {
    const production = await import('../productionEngine');
    const worker = await import('../engine/hostedWorker');
    const cron = await import('../../app/api/cron/check-all/route');
    const engineAdmin = await import('../../app/api/admin/engine/route');
    const enabled = vi.spyOn(production, 'productionEngineEnabled').mockReturnValue(true);
    vi.spyOn(production, 'productionEngineDistribution').mockReturnValue(true);
    const workspace = vi.spyOn(production, 'productionEngineWorkspaceAvailable').mockReturnValue(true);
    const available = vi.spyOn(production, 'productionEngineAvailable').mockReturnValue(true);
    const healthy = { enabled: true, active: true, leader: null, local: null, oldestQueuedAt: null };
    const health = vi.spyOn(worker, 'getHostedWorkerStatus').mockResolvedValue(healthy);
    vi.stubEnv('API_SECRET', 'offline-routing-test');
    const headers = { Authorization: 'Bearer offline-routing-test', 'Content-Type': 'application/json', 'Idempotency-Key': 'scheduler-routing-test' };
    const endpoint = 'http://localhost/api/cron/check-all';
    const schedule = (body: Record<string, unknown> = {}, key = headers['Idempotency-Key']) =>
      cron.POST(new NextRequest(endpoint, { method: 'POST', headers: { ...headers, 'Idempotency-Key': key }, body: JSON.stringify(body) }));
    try {
      await seed('routing');
      const status = await (await api.GET(get())).json();
      expect(status.channels).toMatchObject({ defaultChannel: 'engine6', engine6: true, stable: false, compare: false, preview: false });
      expect(await (await cron.GET(new NextRequest(endpoint, { headers }))).json()).toMatchObject({ engine: 'engine6', notificationModes: ['silent'] });
      expect((await schedule({ notificationMode: 'subscribers' })).status).toBe(409);
      for (const invalid of [{ limit: 0 }, { limit: 501 }, { companySlug: null }, { mode: 'publish' }]) expect((await schedule(invalid)).status).toBe(400);
      const malformed = await cron.POST(new NextRequest(endpoint, { method: 'POST', headers, body: '{' }));
      expect(malformed.status).toBe(400);
      expect(await database.engineRun.count()).toBe(0);
      for (const [name, value] of [['X-PolicyWatcher-Engine', 'stable'], ['X-PolicyWatcher-Mode', 'publish']]) {
        const response = await cron.POST(new NextRequest(endpoint, { method: 'POST', headers: { ...headers, [name]: value } }));
        expect(response.status).toBe(409);
        expect(await database.engineRun.count()).toBe(0);
      }
      const accepted = await schedule({ limit: 500 });
      expect(accepted.status).toBe(202);
      const receipt = await accepted.json();
      expect(receipt).toMatchObject({ engine: 'engine6', accepted: true, status: 'queued', statusUrl: '/api/cron/check-all?runId=' + receipt.runId });
      const stored = await database.engineRun.findUniqueOrThrow({ where: { id: receipt.runId } });
      expect(stored).toMatchObject({ requestedBy: 'scheduler', mode: 'observe', notificationMode: 'silent', selected: 1, requestKey: headers['Idempotency-Key'] });
      expect(JSON.parse(stored.channelMetadataJson!)).toMatchObject({ channel: 'engine6', limit: 500 });
      expect(await (await cron.GET(new NextRequest(endpoint + '?runId=' + receipt.runId, { headers }))).json()).toMatchObject({ runId: receipt.runId, status: 'queued', selected: 1 });
      health.mockResolvedValue({ ...healthy, active: false });
      expect(await (await schedule({ limit: 500 })).json()).toMatchObject({ runId: receipt.runId });
      expect((await schedule({ limit: 499 })).status).toBe(409);
      expect((await schedule({}, 'new-request-during-outage')).status).toBe(503);
      expect((await api.POST(request({ requestKey: 'new-manual-request' }))).status).toBe(503);
      expect((await api.POST(request({ channel: 'stable' }))).status).toBe(409);
      health.mockResolvedValue(healthy);
      const manual = await api.POST(request({ requestKey: 'new-manual-request', limit: 500 }));
      expect(await manual.json()).toMatchObject({ accepted: true, channel: 'engine6' });
      const admin = await engineAdmin.POST(request({ action: 'enqueue', mode: 'observe', requestKey: 'engine-admin-request' }));
      expect(admin.status).toBe(202);
      const adminRun = (await admin.json()).run;
      expect(JSON.parse(adminRun.channelMetadataJson)).toMatchObject({ channel: 'engine6' });
      expect((await cron.GET(new NextRequest(endpoint + '?runId=' + adminRun.id, { headers }))).status).toBe(404);
      expect(await database.scanRun.count()).toBe(0);
      expect((await engineAdmin.POST(request({ action: 'enqueue', mode: 'publish', requestKey: 'disabled-publish' }))).status).toBe(409);
      vi.stubEnv('POLICYWATCHER_ENGINE_PUBLICATION', '1');
      expect(await (await cron.GET(new NextRequest(endpoint, { headers }))).json()).toMatchObject({ mode: 'publish', notificationModes: ['silent'] });
      expect((await schedule({ limit: 500 })).status).toBe(409);
      const published = await (await schedule({}, 'opt-in-publish-request')).json();
      expect(published).toMatchObject({ accepted: true, mode: 'publish', notificationMode: 'silent' });
      const persisted = await database.engineRun.findUniqueOrThrow({ where: { id: published.runId } });
      expect(JSON.parse(persisted.channelMetadataJson!)).toMatchObject({ executionMode: 'publish' });
      const manualObserve = await api.POST(request({ requestKey: 'observe-during-publish' }));
      expect((await database.engineRun.findUniqueOrThrow({ where: { id: (await manualObserve.json()).runId } })).mode).toBe('observe');
      available.mockReturnValue(false);
      expect((await schedule()).status).toBe(503);
      expect((await api.POST(request({}))).status).toBe(503);
      enabled.mockReturnValue(false);
      vi.stubEnv('POLICYWATCHER_ENGINE_V6', '0');
      expect(await (await cron.GET(new NextRequest(endpoint, { headers }))).json()).toMatchObject({ engine: 'stable', notificationModes: ['silent', 'subscribers'] });
      expect((await schedule()).status).toBe(409);
      expect((await api.POST(request({}))).status).toBe(409);
      expect(await database.scanRun.count()).toBe(0);
      const task = await database.engineTask.findFirstOrThrow({ where: { runId: receipt.runId, kind: 'fetch' } });
      const token = 'claim-before-rollback';
      const pending = await database.engineTask.update({ where: { id: task.id }, data: { status: 'running', leaseToken: token,
        leaseExpiresAt: new Date(Date.now() + 60_000), totalAttempts: 1, checkpointJson: '{"preserved":true}' } });
      await database.engineRun.update({ where: { id: receipt.runId }, data: { status: 'running' } });
      await database.engineOrigin.create({ data: { origin: 'https://rollback.example', leaseToken: token, leaseExpiresAt: new Date(Date.now() + 60_000) } });
      await database.engineAttempt.create({ data: { id: 'rollback-attempt', taskId: task.id, stage: 'acquire', generation: 1 } });
      const unrelated = await database.engineRun.create({ data: { requestKey: 'unrelated-private-run', requestedBy: 'test', status: 'completed' } });
      const cancel = (runId: string, note = 'Abort remaining work to restore the stable scanner.') => engineAdmin.POST(request({ action: 'rollback-cancel', runId, note }));
      role = 'auditor';
      expect((await cancel(receipt.runId)).status).toBe(403);
      role = 'admin';
      workspace.mockReturnValue(false);
      expect((await cancel(receipt.runId)).status).toBe(409);
      workspace.mockReturnValue(true);
      const pendingStatus = await (await engineAdmin.GET(get())).json();
      expect(pendingStatus.rollbackRuns).toEqual([{ id: receipt.runId, status: 'running', mode: 'observe', selected: 1 }]);
      expect((await cancel(unrelated.id)).status).toBe(409);
      expect((await cancel(receipt.runId, 'short')).status).toBe(409);
      expect((await engineAdmin.POST(request({ action: 'enqueue', mode: 'observe', requestKey: 'rollback-must-not-enqueue' }))).status).toBe(409);
      expect(await (await cancel(receipt.runId)).json()).toEqual({ status: 'cancelled' });
      expect(await (await cancel(receipt.runId)).json()).toEqual({ status: 'cancelled' });
      expect(await database.engineTask.count({ where: { runId: receipt.runId, activePolicyId: { not: null } } })).toBe(0);
      expect(await database.engineTask.findUnique({ where: { id: task.id } })).toMatchObject({ status: 'cancelled', leaseToken: null, checkpointJson: '{"preserved":true}' });
      expect(await database.engineOrigin.findUnique({ where: { origin: 'https://rollback.example' } })).toMatchObject({ leaseToken: null });
      expect(await database.engineAttempt.findUnique({ where: { id: 'rollback-attempt' } })).toMatchObject({ status: 'cancelled' });
      expect(await database.adminReviewLog.count({ where: { targetId: receipt.runId, action: 'engine_rollback_cancelled' } })).toBe(1);
      await expect(store.fenced({ ...pending, leaseToken: token }, () => Promise.resolve())).rejects.toThrow('engine_lease_lost');
      expect((await schedule({ companySlug: 'no-due-policies-for-rollback-test' })).status).toBe(200);
    } finally { vi.restoreAllMocks(); }
  });
});


describe('administrator source contract editor', () => {
  it('preserves independent evidence, accepts a reviewed replacement and fences stale editors', async () => {
    const { policy } = await seed('editor-inventory');
    await database.engineSourceContract.delete({ where: { policyId: policy.id } });
    const engine = await import('../../app/api/admin/engine/route');
    const scraper = await import('../scraper');
    const destination = { ok: true as const, url: source, pinnedIp: '203.0.113.1' };
    const validate = vi.spyOn(scraper, 'validateOutboundUrl').mockResolvedValue(destination);
    const read = async () => (await engine.GET(get('?policyId=' + policy.id))).json();
    const edit = (contractData: Record<string, unknown>, expectedContractHash?: string | null) =>
      engine.POST(request({ action: 'contract', policyId: policy.id, expectedContractHash, contract: contractData }));
    const referenceText = '# Test reference\n\n' + Array.from({ length: 200 }, (_, n) => 'Reviewed clause number ' + n + ' from an independently authored document.').join('\n\n');
    const doc = structureDocument(referenceText);
    const reference = (referenceVersion: string) => {
      const scope = { sourceUrl: source, language: 'en' as const, referenceVersion };
      return reviewedFixture({ schemaVersion: 1, scope, scopeId: coverageScopeId(scope),
        reference: { method: 'manual_reference', url: source, sha256: digest(referenceText), capturedAt: '2026-11-01T00:00:00Z', reviewedAt: '2026-11-01T00:05:00Z', reviewNote: 'Synthetic inventory reviewed independently for offline editor checks.' },
        units: observedCoverageUnits(doc), sequenceSha256: observedCoverageSequenceDigest(doc) });
    };
    try {
      const v2 = reference('first-reference');
      const pdfUrl = 'https://example.com/annex.pdf';
      const pdfText = 'This separately reviewed attachment contains the controlling record retention clause.';
      const pdfDoc = structureDocument(pdfText);
      const pdfSha = digest('%PDF- fixture attachment');
      const pdfScope = { sourceUrl: pdfUrl, language: 'en' as const, referenceVersion: pdfSha };
      const pdfReference = { schemaVersion: 1 as const, scope: pdfScope, scopeId: coverageScopeId(pdfScope),
        reference: { ...v2.reference, url: pdfUrl, sha256: pdfSha },
        units: observedCoverageUnits(pdfDoc), sequenceSha256: observedCoverageSequenceDigest(pdfDoc) };
      const firstInventory = { ...v2, links: [{ url: pdfUrl, occurrences: 1, purpose: 'attachment' as const }],
        attachments: [{ id: 'editor-annex', url: pdfUrl, mediaType: 'application/pdf' as const, bytesSha256: pdfSha, linkOccurrences: 1,
          coverage: { ...pdfReference, inventorySha256: coverageInventoryDigest(pdfReference) },
          reviewedPdfStructure: { schemaVersion: 1 as const, pages: [{ page: 1, normalizedTextSha256: digest(pdfText),
            units: [['paragraph', pdfText.split(' ').length, 0] as ['paragraph', number, number]] }] } }] };
      const { inventorySha256: ignored, ...firstBody } = firstInventory; void ignored;
      const first = { ...firstBody, inventorySha256: coverageInventoryDigest(firstBody) };
      expect(Buffer.byteLength(JSON.stringify(first))).toBeGreaterThan(64 * 1024);
      const empty = await read();
      expect(empty).toMatchObject({ contract: null, contractHash: null });
      const reviewedDocumentScope = { selector: 'main#policy', reviewNote: 'Synthetic reviewed document root for the authenticated editor test.', outsideUi: [] };
      const reviewedHeaderMetadata = { selector: '#publisher-fields', htmlSha256: digest('Synthetic authored metadata'), reviewNote: 'Verified the exact authored header for the authenticated editor fixture.' };
      const initial = await edit({ ...contract, completenessInventory: first, reviewedDocumentScope, reviewedHeaderMetadata }, null);
      expect(initial.status).toBe(200);
      const loaded = await read();
      expect(loaded.contract.completenessInventory).toEqual(first);
      expect(loaded.contract.reviewedDocumentScope).toEqual(reviewedDocumentScope);
      expect(loaded.contract.reviewedHeaderMetadata).toEqual(reviewedHeaderMetadata);
      expect(loaded.contractHash).toBe((await initial.json()).contractHash);
      expect((await edit({ ...contract })).status).toBe(409);
      expect((await edit({ ...contract, reviewNote: 'Edit ordinary fields without resubmitting the inventory.' }, loaded.contractHash)).status).toBe(200);
      const preserved = await read();
      expect(preserved.contract.completenessInventory.inventorySha256).toBe(first.inventorySha256);
      expect(preserved.contract.completenessInventory.attachments[0].reviewedPdfStructure).toEqual(first.attachments[0].reviewedPdfStructure);
      expect(preserved.contract.reviewedDocumentScope).toEqual(reviewedDocumentScope);
      expect(preserved.contract.reviewedHeaderMetadata).toEqual(reviewedHeaderMetadata);
      expect((await edit({ ...contract, completenessInventory: null }, preserved.contractHash)).status).toBeGreaterThanOrEqual(400);

      let release!: () => void, signal!: () => void;
      const waiting = new Promise<void>(resolve => { signal = resolve; });
      const resume = new Promise<void>(resolve => { release = resolve; });
      validate.mockImplementationOnce(async () => { signal(); await resume; return destination; });
      const race = edit({ ...contract, reviewNote: 'Stale write must fail inside the database transaction.' }, preserved.contractHash);
      await waiting;
      const replacement = reference('second-reference');
      const multipleHeaderPins = ['header#document-title', 'header#regional-clauses'].map(selector => ({
        selector, kind: 'authored_header', htmlSha256: digest(selector), reviewNote: 'Verified the exact authored heading and paragraphs.',
      }));
      let accepted: Response;
      try { accepted = await edit({ ...contract, completenessInventory: replacement, reviewedHeaderMetadata: multipleHeaderPins }, preserved.contractHash); }
      finally { release(); }
      expect(accepted.status).toBe(200);
      expect((await race).status).toBe(409);
      const latest = await read();
      expect(latest.contract.completenessInventory).toEqual(replacement);
      expect(latest.contract.reviewedHeaderMetadata).toEqual(multipleHeaderPins);
      expect((await edit({ ...contract }, preserved.contractHash)).status).toBe(409);
      expect((await edit({ ...contract, reviewNote: 'a'.repeat(512 * 1024) }, latest.contractHash)).status).toBe(413);
      expect((await read()).contractHash).toBe(latest.contractHash);
      expect((await edit({ ...contract, reviewedDocumentScope: null }, latest.contractHash)).status).toBe(200);
      const preservedMulti = await read();
      expect(preservedMulti.contract.reviewedDocumentScope).toBeUndefined();
      expect(preservedMulti.contract.reviewedHeaderMetadata).toEqual(multipleHeaderPins);
      expect((await edit({ ...contract, reviewedHeaderMetadata: null }, preservedMulti.contractHash)).status).toBe(200);
      const cleared = await read();
      expect(cleared.contract.reviewedDocumentScope).toBeUndefined();
      expect(cleared.contract.reviewedHeaderMetadata).toBeUndefined();
      const logs = await database.adminReviewLog.findMany({ where: { targetId: policy.id, action: 'engine_source_contract' }, orderBy: { createdAt: 'asc' } });
      expect(logs.map(row => [row.oldValue, row.newValue])).toEqual([[null, loaded.contractHash], [loaded.contractHash, preserved.contractHash],
        [preserved.contractHash, latest.contractHash], [latest.contractHash, preservedMulti.contractHash], [preservedMulti.contractHash, cleared.contractHash]]);
    } finally { validate.mockRestore(); }
  });
});
