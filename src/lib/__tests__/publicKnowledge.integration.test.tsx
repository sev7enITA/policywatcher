import { NextRequest } from 'next/server';
import { GET as compare } from '../../app/api/compare/route';
import { GET as matrix } from '../../app/api/matrix/route';
import { GET as changes } from '../../app/api/changes/route';
import { GET as suspensions } from '../../app/api/source-suspensions/route';
import { loadCompetitiveAnalysis, persistCompetitiveSnapshot } from '../competitiveAnalysisServer';
import { load } from 'cheerio';
import { PrismaClient } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { createCatalogFixture, operatorRequest } from './fixtures/migratedCatalog';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import GuidesIndex, { generateMetadata as guideIndexMetadata } from '../../app/guides/page';
import Guide, { generateMetadata as guideMetadata } from '../../app/guides/[slug]/page';
import KnowledgeHub from '../../app/knowledge/page';
import KnowledgeCompany, { generateMetadata as companyMetadata } from '../../app/knowledge/companies/[slug]/page';
import KnowledgePolicy, { generateMetadata as policyMetadata } from '../../app/knowledge/companies/[slug]/policies/[id]/page';
import { getPublicKnowledgeCompany, getPublicKnowledgeHub, getPublicKnowledgePolicy } from '../publicKnowledge';

let fixture: ReturnType<typeof createCatalogFixture>;
let client: PrismaClient;
vi.mock('server-only', () => ({}));
vi.mock('../db', () => ({ get db() { return client; } }));

const slug = 'catalog-fixture';
const archiveDate = new Date('2024-02-01T10:00:00Z');
const checkedAt = new Date('2024-05-01T10:00:00Z');
const raw = 'Stored policy body used only for the test fixture';
const digest = createHash('sha256').update(raw).digest('hex');
const companyPage = () => ({ params: Promise.resolve({ slug }) });
const policyPage = (id: string) => ({ params: Promise.resolve({ slug, id }) });

beforeAll(() => { fixture = createCatalogFixture(); client = fixture.client; });
beforeEach(async () => {
  vi.stubEnv('ALLOW_SEEDED_PUBLIC_DATA', 'false');
  await client.company.deleteMany();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
afterAll(async () => { await fixture?.close(); });

async function createPolicy(name: string, method: string, status: string, publicSnapshot: boolean) {
  const company = await client.company.upsert({
    where: { slug }, update: {},
    create: { name: 'Catalog Fixture', slug, industry: 'E-Commerce', website: 'https://catalog.example' },
  });
  return client.policy.create({
    data: {
      companyId: company.id, name, type: 'privacy', jurisdiction: 'EU',
      url: 'https://catalog.example/' + encodeURIComponent(name), currentText: raw, currentHash: digest,
      dataStatus: status, ingestionMethod: method, lastCheckDate: checkedAt,
      snapshots: { create: { version: 1, text: raw, hash: digest, publicEvidence: publicSnapshot, createdAt: archiveDate } },
    },
    include: { snapshots: true },
  });
}

describe('evidence-gated public catalog from SQLite to rendered pages', () => {
  it('keeps seeded, suspended and unpublished policies out of all three catalog surfaces', async () => {
    const hidden = await createPolicy('Seeded preview', 'Seeded', 'Reviewed', true);
    await createPolicy('Suspended source', 'Direct Scrape', 'Needs Review', true);
    await createPolicy('Private snapshot', 'Direct Scrape', 'Available', false);
    const hub = await getPublicKnowledgeHub();
    expect(hub).toMatchObject({ availability: 'empty', counts: { companies: 0, policies: 0, baselines: 0, changes: 0 } });
    expect(await getPublicKnowledgeCompany(slug)).toBeNull();
    expect(await getPublicKnowledgePolicy(slug, hidden.id)).toBeNull();
    const html = renderToStaticMarkup(await KnowledgeHub());
    expect(html).toContain('No records currently pass the publication gate');
    expect(html).not.toContain(hidden.name);
    expect(await policyMetadata(policyPage(hidden.id))).toMatchObject({ robots: { index: false } });
    await expect(KnowledgePolicy(policyPage(hidden.id))).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
    await expect(KnowledgeCompany(companyPage())).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
  });

  it('links published evidence, attributes an archive to its capture date and withholds private material', async () => {
    const policy = await createPolicy('Published privacy record', 'Wayback Cache', 'Reviewed', true);
    await client.policyCheckLog.create({ data: {
      policyId: policy.id, status: 'Available', source: 'wayback', checkedAt, archiveTimestamp: archiveDate,
      textHash: digest, reason: 'Internal catalog diagnostic',
    } });
    const unpublished = await client.policySnapshot.create({
      data: { policyId: policy.id, version: 2, hash: 'private-hash', text: raw, publicEvidence: false },
    });
    const [snapshot] = policy.snapshots;
    const candidate = {
      policyId: policy.id, newSnapshotId: snapshot.id, diff: '[]', aiSummaryEn: raw, aiSummaryIt: raw,
      aiTrainingOptOut: 'Not assessed', aiDataScrapingRestricted: 'Not assessed', aiIpLicensing: 'Not assessed',
      aiPromptRetention: 'Not assessed', overallScore: 2, overallRisk: 'Low', remediationsJson: '[]',
      publicEvidence: true, publicPublishedAt: checkedAt,
    };
    const published = await client.policyChange.create({ data: candidate });
    await client.policyChange.createMany({ data: [
      { ...candidate, publicPublishedAt: new Date('2100-01-01T00:00:00Z') },
      { ...candidate, publicPublishedAt: null },
      { ...candidate, newSnapshotId: unpublished.id },
      { ...candidate, publicEvidence: false },
    ] });
    const hub = await getPublicKnowledgeHub();
    expect(hub.counts).toEqual({ companies: 1, policies: 1, baselines: 1, changes: 1 });
    expect(hub.policies[0]).toMatchObject({ lastCheckedAt: checkedAt.toISOString(), lastRetrievedAt: archiveDate.toISOString() });
    const company = await getPublicKnowledgeCompany(slug);
    const record = await getPublicKnowledgePolicy(slug, policy.id);
    expect(company?.recentChanges.map(change => change.id)).toEqual([published.id]);
    expect(record?.changes.map(change => change.id)).toEqual([published.id]);
    expect(record?.baselines).toEqual([{ version: 1, hash: digest, publishedAt: archiveDate.toISOString() }]);
    expect(await getPublicKnowledgePolicy('other-company', policy.id)).toBeNull();
    expect(await companyMetadata(companyPage())).toMatchObject({ alternates: { canonical: expect.stringContaining('/knowledge/companies/' + slug) } });
    expect(await policyMetadata(policyPage(policy.id))).toMatchObject({ alternates: { canonical: expect.stringContaining('/policies/' + policy.id) } });
    const pages = await Promise.all([KnowledgeHub(), KnowledgeCompany(companyPage()), KnowledgePolicy(policyPage(policy.id))]);
    for (const page of pages) {
      const html = renderToStaticMarkup(page);
      expect(html).toContain(policy.name);
      expect(html).toContain(published.id);
      for (const privateValue of [raw, 'private-hash', 'Internal catalog diagnostic']) expect(html).not.toContain(privateValue);
    }
    await client.policy.update({ where: { id: policy.id }, data: { dataStatus: 'Unavailable' } });
    expect((await getPublicKnowledgeHub()).counts.changes).toBe(0);
    expect(await getPublicKnowledgePolicy(slug, policy.id)).toBeNull();
  });

  it.each(['en', 'it'])('links the %s reading guide to current public evidence only', async lang => {
    const published = await createPolicy('Reviewed public notice', 'Direct Scrape', 'Reviewed', true);
    const hidden = await createPolicy('Private working draft', 'Direct Scrape', 'Needs Review', true);
    const guideSlug = 'privacy-policy-changes';
    const searchParams = Promise.resolve({ lang });
    const props = { params: Promise.resolve({ slug: guideSlug }), searchParams };
    const index = renderToStaticMarkup(await GuidesIndex({ searchParams }));
    const guide = renderToStaticMarkup(await Guide(props));
    const indexSchema = JSON.parse(load(index)('script[type="application/ld+json"]').first().text());
    const guideSchema = JSON.parse(load(guide)('script[type="application/ld+json"]').first().text());
    expect(indexSchema).toMatchObject({ '@type': 'CollectionPage', inLanguage: lang });
    expect(guideSchema).toMatchObject({ '@type': 'Article', inLanguage: lang });
    expect(index).toContain('/guides/' + guideSlug);
    expect(guide).toContain('/knowledge/companies/' + slug + '/policies/' + published.id);
    expect(guide).not.toContain(hidden.id);
    const detailMetadata = await guideMetadata(props);
    const indexMetadata = await guideIndexMetadata({ searchParams });
    expect(detailMetadata.alternates?.canonical).toBe(guideSchema.mainEntityOfPage);
    expect(indexMetadata.alternates?.canonical).toBe(indexSchema.url);
    expect(detailMetadata.alternates?.languages).toHaveProperty('it');
  });

  it('renders service unavailability separately from an absent record and hides diagnostic details', async () => {
    const failure = new Error('private storage diagnostic');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(client.company, 'findMany').mockRejectedValue(failure);
    vi.spyOn(client.company, 'findFirst').mockRejectedValue(failure);
    vi.spyOn(client.policy, 'findFirst').mockRejectedValue(failure);
    const props = policyPage(randomUUID());
    const pages = await Promise.all([KnowledgeHub(), KnowledgeCompany(companyPage()), KnowledgePolicy(props)]);
    for (const page of pages) {
      const html = renderToStaticMarkup(page);
      expect(html).toMatch(/temporarily unavailable/i);
      expect(html).not.toContain(failure.message);
    }
    expect(await companyMetadata(companyPage())).toMatchObject({ robots: { index: false } });
    expect(await policyMetadata(props)).toMatchObject({ robots: { index: false } });
  });
});

describe('public API and internal metrics over the migrated catalog', () => {
  const request = (path: string) => new NextRequest('https://catalog.example' + path);

  it('uses the selected document cohort and excludes the reference company from its industry benchmark', async () => {
    const policy = await createPolicy('Comparison notice', 'Direct Scrape', 'Reviewed', true);
    const peer = await client.company.create({ data: {
      name: 'Peer fixture', slug: 'peer-fixture', industry: 'E-Commerce', website: 'https://peer.example',
    } });
    const peerPolicy = await createPolicy('Peer notice', 'Direct Scrape', 'Reviewed', true);
    await client.policy.update({ where: { id: peerPolicy.id }, data: { companyId: peer.id } });
    await client.company.create({ data: { name: 'No data', slug: 'no-data', industry: 'E-Commerce', website: 'https://empty.example' } });
    for (const [source, score] of [[policy, 8], [peerPolicy, 2]] as const) {
      await client.policyChange.create({ data: {
        policyId: source.id, newSnapshotId: source.snapshots[0].id, diff: '[]', aiSummaryEn: 'Public change',
        aiSummaryIt: 'Modifica pubblica', aiTrainingOptOut: 'Not assessed', aiDataScrapingRestricted: 'Not assessed',
        aiIpLicensing: 'Not assessed', aiPromptRetention: 'Not assessed', overallScore: score, overallRisk: score > 6 ? 'High' : 'Low',
        remediationsJson: '[]', publicEvidence: true, publicPublishedAt: checkedAt,
      } });
    }
    const query = '/api/compare?documents=privacy&companyA=' + policy.companyId + '&companyB=';
    const profile = await (await compare(request(query + peer.id))).json();
    expect(profile.companyA).toMatchObject({ overallScore: 8, overallRisk: 'High', coverage: { complete: true } });
    expect(profile.companyB).toMatchObject({ overallScore: 2, policiesCount: 1 });
    const industry = await (await compare(request(query + 'industry-average'))).json();
    expect(industry.companyB).toMatchObject({ overallScore: 2, benchmarkCompanies: 1, excludedIncompleteCompanies: 1 });
    const grid = await (await matrix(request('/api/matrix?documents=privacy'))).json();
    expect(grid.companies).toContainEqual(expect.objectContaining({ id: peer.id, coverage: expect.objectContaining({ assessedTypes: ['privacy'] }) }));
    const filter = '/api/changes?documents=privacy&risk=High&industry=E-Commerce&company=' + policy.companyId;
    const timeline = await (await changes(request(filter + '&pageSize=1'))).json();
    expect(timeline).toMatchObject({ pageSize: 1, total: 1, totalPages: 1, changes: [expect.objectContaining({ overallScore: 8 })] });
    expect((await (await changes(request(filter + '&page=2&pageSize=1'))).json()).changes).toEqual([]);
  });

  it('shows a suspended source identity and keeps its stored policy body out of the response', async () => {
    const hidden = await createPolicy('Awaiting review', 'Direct Scrape', 'Needs Review', false);
    await createPolicy('Available notice', 'Direct Scrape', 'Reviewed', true);
    const result = await (await suspensions(request('/api/source-suspensions?documents=privacy'))).json();
    expect(result).toMatchObject({ returned: 1, dataExposed: false, sources: [
      expect.objectContaining({ id: hidden.id, policyName: 'Awaiting review', sourceHost: 'catalog.example' }),
    ] });
    expect(JSON.stringify(result)).not.toContain(raw);
  });

  it('counts configured policies and persists a competitive snapshot once per fingerprint', async () => {
    await createPolicy('Benchmark source', 'Direct Scrape', 'Reviewed', true);
    const report = await loadCompetitiveAnalysis('en');
    expect(report.metrics.values.companies).toMatchObject({ value: 1, state: 'measured' });
    expect(report.metrics.values.configuredPolicies).toMatchObject({ value: 1, state: 'measured' });
    expect(report.currentSnapshot).toBeTruthy();
    const snapshot = report.currentSnapshot!;
    expect(await persistCompetitiveSnapshot({ snapshot, actorRole: 'admin' })).toBe('created');
    expect(await persistCompetitiveSnapshot({ snapshot, actorRole: 'admin' })).toBe('unchanged');
    const italian = await loadCompetitiveAnalysis('it');
    expect(italian.history).toContainEqual(expect.objectContaining({ fingerprint: snapshot.fingerprint }));
  });
});

function publicChangeFixture(policy: Awaited<ReturnType<typeof createPolicy>>) {
  return {
    policyId: policy.id, newSnapshotId: policy.snapshots[0].id, diff: '[]', aiSummaryEn: 'Public notice',
    aiSummaryIt: 'Avviso pubblico', aiTrainingOptOut: 'Not assessed', aiDataScrapingRestricted: 'Not assessed',
    aiIpLicensing: 'Not assessed', aiPromptRetention: 'Not assessed', overallScore: 2, overallRisk: 'Low',
    remediationsJson: '[]', publicEvidence: true, publicPublishedAt: checkedAt,
  };
}

describe('webhook delivery through the publication gate', () => {
  it('queues only published evidence, retries temporary failures and rechecks visibility before sending', async () => {
    const { runWebhookDeliveryCycle, getWebhookDeliveryOperations, scheduleWebhookDeliveryRetry } = await import('../webhookDeliveryData');
    const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubEnv('POLICYWATCHER_WEBHOOK_ENDPOINTS_JSON', '');
    expect(await runWebhookDeliveryCycle()).toMatchObject({ configured: false, attempted: 0 });
    const origin = 'https://receiver.example';
    vi.stubEnv('POLICYWATCHER_WEBHOOK_ALLOWED_ORIGINS', origin);
    vi.stubEnv('POLICYWATCHER_WEBHOOK_ENDPOINTS_JSON', JSON.stringify([{
      id: 'fixture', url: origin + '/notices', secret: randomUUID(), active: true, locale: 'en', startAt: archiveDate.toISOString(),
    }]));
    const policy = await createPolicy('Subscriber notice', 'Direct Scrape', 'Reviewed', true);
    const privateSnapshot = await client.policySnapshot.create({ data: {
      policyId: policy.id, version: 2, hash: randomUUID(), text: raw, publicEvidence: false,
    } });
    const change = publicChangeFixture(policy);
    const published = await client.policyChange.create({ data: change });
    await client.policyChange.createMany({ data: [
      { ...change, publicPublishedAt: new Date('2100-01-01') },
      { ...change, newSnapshotId: privateSnapshot.id },
    ] });
    const now = new Date();
    expect(await runWebhookDeliveryCycle(now)).toMatchObject({ enqueued: 1, attempted: 1, retry: 1 });
    const [queued] = (await getWebhookDeliveryOperations()).recentDeliveries;
    expect(queued).toMatchObject({ changeId: published.id, status: 'retry', attemptCount: 1 });
    expect(await scheduleWebhookDeliveryRetry(queued.id)).toBeNull();
    expect(await runWebhookDeliveryCycle(now)).toMatchObject({ enqueued: 0, attempted: 0 });
    await client.policyChange.update({ where: { id: published.id }, data: { publicEvidence: false } });
    expect(await runWebhookDeliveryCycle(queued.nextAttemptAt!)).toMatchObject({ enqueued: 0, attempted: 1, failed: 1 });
    expect(transport).toHaveBeenCalledTimes(1);
    await client.policyChange.update({ where: { id: published.id }, data: { publicEvidence: true } });
    expect(await scheduleWebhookDeliveryRetry(queued.id)).toMatchObject({ status: 'retry' });
    transport.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await runWebhookDeliveryCycle(new Date())).toMatchObject({ delivered: 1, retry: 0, failed: 0 });
    expect((await getWebhookDeliveryOperations()).metrics).toMatchObject({ total: 1, delivered: 1 });
    expect((await client.webhookDeliveryAttempt.findMany({ orderBy: { attemptNumber: 'asc' } })).map(row => row.outcome))
      .toEqual(['retry', 'failed', 'delivered']);
    expect(transport).toHaveBeenCalledTimes(2);
  });
});

it('uses the same publication date and snapshot across enterprise lists, detail and evidence exports', async () => {
  const { getEnterpriseChange, listEnterpriseCompanies, listEnterpriseChanges } = await import('../enterpriseApiData');
  const { getPublicEvidencePacket, listPublicEvidencePacketSummaries } = await import('../evidencePacketData');
  const { getPublicEvidenceCollection } = await import('../evidenceCollectionData');
  const policy = await createPolicy('Privacy and retention', 'Direct Scrape', 'Reviewed', true);
  const fixture = publicChangeFixture(policy);
  const published = await client.policyChange.create({ data: fixture });
  const embargoed = await client.policyChange.create({ data: { ...fixture, publicPublishedAt: new Date('2100-01-01') } });
  const unscheduled = await client.policyChange.create({ data: { ...fixture, publicPublishedAt: null } });
  const paging = { page: 1, pageSize: 10 };
  const catalog = await listEnterpriseCompanies({ ...paging, industry: 'E-Commerce', query: 'Catalog' });
  expect(catalog.data[0]?.policies[0]?.changes.map(c => c.id)).toEqual([published.id]);
  const changes = await listEnterpriseChanges({ ...paging, companySlug: slug, risk: 'Low', region: 'EU' });
  expect(changes.data.map(c => c.id)).toEqual([published.id]);
  expect(await getEnterpriseChange(published.id)).toMatchObject({ id: published.id, evidence: { publicEvidence: true } });
  expect((await listPublicEvidencePacketSummaries()).map(row => row.id)).toEqual([published.id]);
  const evidence = await getPublicEvidenceCollection([published.id]);
  expect(evidence?.selection).toMatchObject({ count: 1, changeIds: [published.id] });
  for (const withheld of [embargoed, unscheduled]) {
    expect(await getEnterpriseChange(withheld.id)).toBeNull();
    expect(await getPublicEvidencePacket(withheld.id)).toBeNull();
    expect(await getPublicEvidenceCollection([published.id, withheld.id])).toBeNull();
  }
});

it('reconciles an actual SQLite backfill, preserves stable identities on retry and detects metadata drift', async () => {
  const { runDocumentEvidenceBackfill } = await import('../documentEvidenceMigration');
  const { reconcileDocumentEvidence, verifyDocumentEvidenceActivation } = await import('../documentEvidenceReconciliation');
  const policy = await createPolicy('Historical notice', 'Direct Scrape', 'Reviewed', true);
  await client.policyChange.create({ data: publicChangeFixture(policy) });
  const preview = await runDocumentEvidenceBackfill({ apply: false, client });
  expect(preview).toMatchObject({ status: 'ready', processed: { companies: 0, policies: 0 } });
  expect(await client.document.count()).toBe(0);
  expect(await client.$transaction(tx => verifyDocumentEvidenceActivation(tx))).toMatchObject({ status: 'blocked' });
  const apply = () => runDocumentEvidenceBackfill({ apply: true, client });
  const migrated = await apply();
  expect(migrated).toMatchObject({
    status: 'applied', processed: { companies: 1, policies: 1 }, reconciliation: { status: 'reconciled', errorCount: 0 },
  });
  const entity = await client.entity.findFirstOrThrow({ where: { legacyCompanyId: policy.companyId } });
  const retried = await apply();
  expect(retried.canonicalAfter).toEqual(migrated.canonicalAfter);
  expect((await client.entity.findFirstOrThrow({ where: { legacyCompanyId: policy.companyId } })).publicId).toBe(entity.publicId);
  expect(await client.$transaction(tx => verifyDocumentEvidenceActivation(tx))).toMatchObject({ status: 'reconciled' });
  await client.entity.update({ where: { id: entity.id }, data: { name: 'Stale company name' } });
  const inspected = await client.$transaction(tx => reconcileDocumentEvidence(tx));
  expect(inspected.status).toBe('blocked');
  expect(inspected.issues).toContainEqual(expect.objectContaining({ code: 'entity_projection_mismatch', legacyId: policy.companyId }));
  expect(JSON.stringify(inspected)).not.toContain(raw);
});

describe('operator workflows over an isolated catalog', () => {
  it('audits a changed source, preserves its public baseline and recognizes a repeated operator edit', async () => {
    const { POST, PATCH } = await import('../../app/api/admin/policies/route');
    const path = '/api/admin/policies';
    const old = await createPolicy('Migrating source', 'Direct Scrape', 'Reviewed', true);
    const update = { id: old.id, retrievalUrl: 'https://catalog.example/updated-source', note: 'New official document endpoint' };
    const accepted = await PATCH(await operatorRequest(path, 'PATCH', update));
    expect(await accepted.json()).toMatchObject({ success: true, changed: true, requiresRebaseline: true });
    const retry = await PATCH(await operatorRequest(path, 'PATCH', update));
    expect(await retry.json()).toMatchObject({ success: true, changed: false, requiresRebaseline: true });
    expect(await client.adminReviewLog.count({ where: { targetId: old.id, action: 'policy_source_migration_requested' } })).toBe(1);
    expect(await client.policySnapshot.count({ where: { policyId: old.id, publicEvidence: true } })).toBe(1);
    const requested = { companyId: old.companyId, name: 'Terms of service', type: 'terms', jurisdiction: 'EU', url: 'https://catalog.example/terms' };
    const configured = await POST(await operatorRequest(path, 'POST', requested));
    expect(configured.status).toBe(201);
    expect(await configured.json()).toMatchObject({ policy: { dataStatus: 'Configured', ingestionMethod: 'Seeded' } });
    expect((await POST(await operatorRequest(path, 'POST', requested))).status).toBe(409);
  });
  it('allows inquiry resolution only against published evidence and records the operator decision atomically', async () => {
    const { GET, PATCH } = await import('../../app/api/admin/inquiries/route');
    const path = '/api/admin/inquiries';
    const policy = await createPolicy('Review source', 'Direct Scrape', 'Reviewed', true);
    const fixture = publicChangeFixture(policy);
    const later = await client.policyChange.create({ data: { ...fixture, publicPublishedAt: new Date('2100-01-01') } });
    const published = await client.policyChange.create({ data: fixture });
    const inquiry = await client.policyInquiry.create({ data: {
      publicToken: randomUUID(), activeDedupeKey: randomUUID(), dedupeKey: randomUUID(), kind: 'verify_existing',
    } });
    const resolve = async (changeId: string) => PATCH(await operatorRequest(path, 'PATCH', {
      inquiryId: inquiry.id, action: 'resolve_change', changeId, adminNote: 'Checked source publication',
    }));
    expect((await resolve(later.id)).status).toBe(400);
    expect(await client.adminReviewLog.count({ where: { targetId: inquiry.id } })).toBe(0);
    expect(await (await resolve(published.id)).json()).toMatchObject({
      success: true, inquiry: { status: 'Resolved', resolvedChangeId: published.id, matchedCompanyId: policy.companyId, activeDedupeKey: null },
    });
    expect(await client.adminReviewLog.count({ where: { targetId: inquiry.id, policyChangeId: published.id } })).toBe(1);
    expect((await GET(await operatorRequest(path + '?status=Resolved', 'GET'))).status).toBe(200);
    expect((await GET(await operatorRequest(path + '?status=Resolved&status=Proposed', 'GET'))).status).toBe(400);
    expect((await GET(await operatorRequest(path + '?status=unknown', 'GET'))).status).toBe(400);
  });
});

vi.mock('../mailer', async (importOriginal) => ({
  ...await importOriginal<typeof import('../mailer')>(),
  sendWeeklyDigest: vi.fn().mockResolvedValue(true),
  sendMonthlyDigest: vi.fn().mockResolvedValue(true),
}));

describe('subscriber digest publication window', () => {
  it.each(['weekly', 'monthly'] as const)('limits the %s digest to evidence published during the period', async frequency => {
    const { sendMonthlyDigest, sendWeeklyDigest } = await import('../mailer');
    const { GET } = frequency === 'weekly'
      ? await import('../../app/api/cron/weekly/route')
      : await import('../../app/api/cron/monthly/route');
    const send = vi.mocked(frequency === 'weekly' ? sendWeeklyDigest : sendMonthlyDigest);
    send.mockClear();
    const policy = await createPolicy('Digest publication', 'Direct Scrape', 'Reviewed', true);
    const privateSnapshot = await client.policySnapshot.create({ data: {
      policyId: policy.id, version: 2, hash: digest, text: raw, publicEvidence: false,
    } });
    const recent = new Date(Date.now() - 3_600_000);
    const candidate = {
      policyId: policy.id, newSnapshotId: policy.snapshots[0].id, diff: '[]', aiSummaryEn: raw, aiSummaryIt: raw,
      aiTrainingOptOut: 'Not assessed', aiDataScrapingRestricted: 'Not assessed', aiIpLicensing: 'Not assessed',
      aiPromptRetention: 'Not assessed', overallScore: 2, overallRisk: 'Low', remediationsJson: '[]',
      publicEvidence: true, publicPublishedAt: recent,
    };
    const published = await client.policyChange.create({ data: { ...candidate, createdAt: archiveDate } });
    await client.policyChange.createMany({ data: [
      { ...candidate, publicPublishedAt: null },
      { ...candidate, publicPublishedAt: new Date(Date.now() + 86_400_000) },
      { ...candidate, publicPublishedAt: archiveDate },
      { ...candidate, newSnapshotId: privateSnapshot.id },
      { ...candidate, publicEvidence: false },
    ] });
    await client.subscriber.deleteMany();
    const subscriber = await client.subscriber.create({ data: { email: frequency + '@example.invalid',
      frequency: 'WEEKLY', industries: 'E-Commerce', regions: 'EU',
    } });
    const token = randomUUID();
    vi.stubEnv('API_SECRET', token);
    const response = await GET(new NextRequest('https://catalog.example/api/cron/' + frequency, {
      headers: { authorization: 'Bearer ' + token },
    }));
    expect(response.status).toBe(200);
    expect(send).toHaveBeenCalledExactlyOnceWith(subscriber.email, undefined,
      [expect.objectContaining({ changeId: published.id })], subscriber.unsubscribeToken);
  });
});

describe('public detail links and social cards', () => {
  it('shows the published assessment on all four detail surfaces and withholds scheduled records', async () => {
    const changePage = await import('../../app/change/[id]/page');
    const embedPage = await import('../../app/embed/change/[id]/page');
    const evidencePage = await import('../../app/evidence/[changeId]/page');
    const sharePage = await import('../../app/share/[id]/page');
    const policy = await createPolicy('Distribution notice', 'Direct Scrape', 'Reviewed', true);
    const candidate = publicChangeFixture(policy);
    const published = await client.policyChange.create({ data: { ...candidate, createdAt: checkedAt } });
    const future = await client.policyChange.create({ data: {
      ...candidate, publicPublishedAt: new Date('2100-01-01'), tldrEn: 'Unreleased preview assessment',
    } });
    const props = (id: string, lang = 'en') => ({ params: Promise.resolve({ id }), searchParams: Promise.resolve({ lang }) });
    const evidenceProps = (id: string) => ({ params: Promise.resolve({ changeId: id }) });
    for (const page of [changePage, embedPage]) {
      await expect(page.default(props(future.id))).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
      const html = renderToStaticMarkup(await page.default(props(published.id)));
      expect(html).toContain(policy.name);
      const metadata = await page.generateMetadata(props(published.id));
      expect(JSON.stringify(metadata)).toContain(published.id);
    }
    await expect(evidencePage.default(evidenceProps(future.id))).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
    expect(renderToStaticMarkup(await evidencePage.default(evidenceProps(published.id)))).toContain(policy.name);
    expect(await evidencePage.generateMetadata(evidenceProps(future.id))).toMatchObject({ robots: { index: false } });
    const social = await sharePage.generateMetadata(props(policy.id, 'en'));
    expect(social.description).toBe(candidate.aiSummaryEn);
    expect(JSON.stringify(social.alternates)).toContain(published.id);
    const shared = renderToStaticMarkup(await sharePage.default(props(policy.id, 'it')));
    expect(shared).toContain(candidate.aiSummaryIt);
    expect(shared).not.toContain('Unreleased preview assessment');
  });
});

it('accepts a calendar-checked inquiry and returns only the published portfolio comparison', async () => {
  const { POST } = await import('../../app/api/policy-inquiries/route');
  const policy = await createPolicy('Subscriber notice', 'Direct Scrape', 'Reviewed', true);
  const template = publicChangeFixture(policy);
  const visible = await client.policyChange.create({ data: template });
  await client.policyChange.create({ data: { ...template, publicPublishedAt: new Date('2100-01-01'), tldrEn: 'Pending' } });
  const body = { lang: 'en', companyName: 'Catalog Fixture', sourceUrl: policy.url, policyTypes: ['privacy'],
    noticeDate: '2024-02-29', effectiveDate: '2024-03-01T00:00:00.000Z' };
  const submit = (fields: Record<string, unknown>) => POST(new NextRequest('https://catalog.example/api/policy-inquiries', {
    method: 'POST', body: JSON.stringify({ ...body, ...fields }),
  }));
  expect((await submit({ noticeDate: '2025-02-29' })).status).toBe(400);
  expect((await submit({ policyTypes: ['undocumented'] })).status).toBe(400);
  expect((await submit({ effectiveDate: { day: 1 } })).status).toBe(400);
  const receipt = await (await submit({})).json();
  expect(receipt).toMatchObject({ state: 'matched', portfolio: { startingEvidenceCount: 1 },
    changes: [expect.objectContaining({ id: visible.id })] });
  expect(await client.policyInquiry.count({ where: { matchedCompanyId: policy.companyId } })).toBe(0);
});

it('imports two archived versions exactly once and keeps retrospective evidence out of citizen notifications', async () => {
  const { importOfficialComparison, OFFICIAL_ARCHIVE_KIND } = await import('../officialArchive');
  await createPolicy('Publisher archive', 'Direct Scrape', 'Reviewed', true);
  const capture = (label: string, capturedAt: string) => {
    const text = ('Publisher privacy statement for ' + label + '. ').repeat(21);
    return { label, capturedAt, effectiveAt: capturedAt.slice(0, 10), sourceUrl: 'https://catalog.example/' + label,
      text, hash: createHash('sha256').update(text).digest('hex'), httpStatus: 200 };
  };
  const draft = { companySlug: slug, title: 'Archived privacy terms', documentType: 'privacy', jurisdiction: 'EU',
    archiveIndexUrl: 'https://catalog.example/archive', older: capture('january', '2024-01-01T12:00:00Z'),
    newer: capture('july', '2024-07-01T12:00:00Z') };
  const run = (input: typeof draft) => client.$transaction(tx => importOfficialComparison(tx, input));
  await expect(run({ ...draft, newer: { ...draft.newer, hash: draft.older.hash } })).rejects.toThrow('hash mismatch');
  const first = await run(draft);
  expect(first.created).toBe(true);
  expect(await run(draft)).toEqual({ id: first.id, created: false });
  const change = await client.change.findUniqueOrThrow({ where: { publicId: first.id } });
  expect(change).toMatchObject({ kind: OFFICIAL_ARCHIVE_KIND, publicEvidence: true });
  const versions = await client.version.findMany({ where: { documentId: change.documentId }, orderBy: { sequence: 'asc' } });
  expect(versions.map(row => [row.sequence, row.contentHash])).toEqual([[1, draft.older.hash], [2, draft.newer.hash]]);
  const audit = await client.adminReviewLog.findMany({ where: { targetId: change.id } });
  expect(audit).toHaveLength(1);
  expect(JSON.stringify(audit)).not.toContain(draft.older.text);
  expect(await client.policyChange.count()).toBe(0);
});

it('builds a localized agent briefing with citations only to the matching published evidence', async () => {
  const changeBrief = await import('../../app/api/v1/agent/change-brief/route');
  const observatory = await import('../../app/api/v1/agent/observatory-brief/route');
  const policy = await createPolicy('Subscriber notice', 'Direct Scrape', 'Reviewed', true);
  const template = publicChangeFixture(policy);
  const published = await client.policyChange.create({ data: template });
  await client.policyChange.create({ data: { ...template, publicPublishedAt: null, tldrIt: 'In revisione' } });
  const base = 'https://catalog.example/api/v1/agent/';
  const get = (query: string) => changeBrief.GET(new NextRequest(base + 'change-brief?' + query));
  const result = await (await get('companySlug=' + slug + '&lang=it&limit=2')).json();
  expect(result.resultCount).toBe(1);
  expect(result.answerContext).toContain(template.aiSummaryIt);
  expect(result.citations.split('\n')).toEqual(['https://policywatcher.online/change/' + published.id, policy.url]);
  const empty = await (await get('topic=unlistedtopic')).json();
  expect(empty).toMatchObject({ resultCount: 0, citations: '' });
  expect(await (await get('limit=invalid')).json()).toHaveProperty('error');
  const external = await (await observatory.GET(new NextRequest(base + 'observatory-brief?lang=en&limit=1'))).json();
  expect(external).toMatchObject({ resultCount: 1, citations: expect.stringMatching(/^https:/) });
  expect(external.boundary).toContain('manually curated');
});

it('carries the tenant and request identity through the enterprise HTTP evidence workflow', async () => {
  const identity = await import('../enterpriseApiAuth');
  const manifest = await import('../../app/api/v2/manifest/route');
  const companies = await import('../../app/api/v2/companies/route');
  const list = await import('../../app/api/v2/changes/route');
  const detail = await import('../../app/api/v2/changes/[changeId]/route');
  const source = await import('../../app/api/v2/sources/[sourceId]/continuity/route');
  const req = (path: string) => new NextRequest('https://catalog.example/api/v2/' + path,
    { headers: { 'x-request-id': 'enterprise-test-request' } });
  vi.stubEnv('POLICYWATCHER_ENTRA_ALLOWED_TENANTS', '*');
  vi.stubEnv('POLICYWATCHER_ENTRA_AUDIENCES', 'api://catalog');
  vi.stubEnv('POLICYWATCHER_APIM_SHARED_SECRET', '');
  const unauthorized = await manifest.GET(req('manifest'));
  expect(unauthorized.status).toBe(401);
  expect(unauthorized.headers.get('www-authenticate')).toContain('Bearer');
  vi.spyOn(identity, 'authenticateEnterpriseRequest').mockResolvedValue({ ok: true, context: {
    tenantId: 'fixture-tenant', subjectId: 'fixture-service', clientId: null, username: null,
    authentication: 'application', scopes: [], roles: ['PolicyWatcher.Read.All'],
  } });
  const policy = await createPolicy('Enterprise notice', 'Direct Scrape', 'Reviewed', true);
  const template = publicChangeFixture(policy);
  const record = await client.policyChange.create({ data: template });
  const privateRecord = await client.policyChange.create({ data: { ...template, publicEvidence: false } });
  const response = await list.GET(req('changes?companySlug=' + slug + '&risk=Low'));
  expect(response.headers.get('x-request-id')).toBe('enterprise-test-request');
  expect(response.headers.get('cache-control')).toContain('private');
  expect(await response.json()).toMatchObject({ apiVersion: 'v2', data: [{ id: record.id }],
    meta: { tenantId: 'fixture-tenant', requestId: 'enterprise-test-request' } });
  const params = (changeId: string) => ({ params: Promise.resolve({ changeId }) });
  expect(await (await detail.GET(req('changes/' + record.id), params(record.id))).json())
    .toMatchObject({ data: { id: record.id } });
  expect((await detail.GET(req('changes/' + privateRecord.id), params(privateRecord.id))).status).toBe(404);
  expect((await companies.GET(req('companies?pageSize=1'))).status).toBe(200);
  expect((await source.GET(req('sources/' + policy.id + '/continuity'), { params: Promise.resolve({ sourceId: policy.id }) })).status).toBe(200);
  expect((await list.GET(req('changes?risk=unknown'))).status).toBe(400);
  expect((await manifest.GET(req('manifest'))).status).toBe(200);
});
