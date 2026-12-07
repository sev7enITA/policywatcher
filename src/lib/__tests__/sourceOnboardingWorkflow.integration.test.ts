import { NextRequest } from 'next/server';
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

it('records each discovery decision once, including when two reviewers act on the same proposal', async () => {
  const { PATCH: review } = await import('../../app/api/admin/policy-discovery/route');
  const company = await catalog.client.company.create({ data: {
    slug: 'review-team', name: 'Review Team', website: 'https://review.example', industry: 'FinTech',
  } });
  const candidate = await catalog.client.policyDiscoveryCandidate.create({ data: { companyId: company.id, name: 'Terms',
    type: 'terms', url: 'https://review.example/terms', jurisdiction: 'EU', confidence: 90,
    discoverySource: 'manual', retrievalSource: 'direct', reason: 'Official navigation', } });
  const request = async (decision: string) => review(await operatorRequest('/api/admin/policy-discovery', 'PATCH', {
    candidateId: candidate.id, decision,
  }));
  const approved = await request('approve');
  expect(approved.status).toBe(200);
  expect((await request('reject')).status).toBe(409);
  expect(await catalog.client.policyDiscoveryCandidate.findUniqueOrThrow({ where: { id: candidate.id } }))
    .toMatchObject({ status: 'Approved', createdPolicyId: expect.any(String) });
  expect(await catalog.client.adminReviewLog.count({ where: { targetId: candidate.id } })).toBe(1);

  const stillOpen = await catalog.client.policyDiscoveryCandidate.create({ data: { companyId: company.id, name: 'Cookies',
    type: 'cookie', url: 'https://review.example/cookies', jurisdiction: 'EU', confidence: 80,
    discoverySource: 'manual', retrievalSource: 'direct', reason: 'Official contact', } });
  const path = '/api/admin/policy-discovery';
  const reviewRequest = () => operatorRequest(path, 'PATCH', { candidateId: stillOpen.id, decision: 'reject' });
  // Both requests must share a valid session key, as they do within a deployment.
  const incoming = await reviewRequest();
  const duplicate = new NextRequest(incoming.clone());
  const responses = await Promise.all([review(incoming), review(duplicate)]);
  expect(responses.map(res => res.status).sort()).toEqual([200, 409]);
  expect(await catalog.client.adminReviewLog.count({ where: { targetId: stillOpen.id } })).toBe(1);
});

it('reports shared source URLs and enforces the operator remediation lifecycle', async () => {
  const { GET: view, PATCH: edit } = await import('../../app/api/admin/source-reliability/route');
  const path = '/api/admin/source-reliability';
  const company = await catalog.client.company.create({ data: { slug: 'source-inventory', name: 'Inventory', website: 'https://sources.example', industry: 'FinTech' } });
  const sourceUrl = 'https://sources.example/terms';
  const first = await catalog.client.policy.create({ data: { companyId: company.id, currentText: '', currentHash: '', name: 'Terms EU', type: 'terms', url: sourceUrl, jurisdiction: 'EU' } });
  await catalog.client.policy.create({ data: { companyId: company.id, currentText: '', currentHash: '', name: 'Terms UK', type: 'terms', url: sourceUrl, jurisdiction: 'UK' } });
  const issue = await catalog.client.sourceRemediationIssue.create({ data: { sourceUrl, retrievalKey: sourceUrl, status: 'Open',
    affectedPolicyIdsJson: JSON.stringify([first.id]), reasonCode: 'source_unavailable' } });
  const report = await (await view(await operatorRequest(path, 'GET'))).json();
  expect(report.inventory.duplicateGroups).toContainEqual(expect.objectContaining({ records: expect.arrayContaining([expect.objectContaining({ policyId: first.id })]) }));
  expect(report.remediationIssues).toContainEqual(expect.objectContaining({ id: issue.id, affectedPolicies: [expect.objectContaining({ id: first.id })] }));
  const transition = async (status: string) => edit(await operatorRequest(path, 'PATCH', { issueId: issue.id, status }));
  expect((await transition('Open')).status).toBe(409);
  expect((await transition('Resolved')).status).toBe(409);
  await catalog.client.sourceRemediationIssue.update({ where: { id: issue.id }, data: { status: 'Recovered', recoveredAt: new Date() } });
  expect(await (await transition('Resolved')).json()).toMatchObject({ issue: { status: 'Resolved', resolvedAt: expect.any(String) } });
  expect(await (await transition('Open')).json()).toMatchObject({ issue: { status: 'Open', resolvedAt: null } });
});

it('revalidates private evidence on publication, logs the decision and withdraws held evidence', async () => {
  const { sha256Text } = await import('../documentEvidenceSync');
  const db = catalog.client;
  const source = 'https://qa.example/privacy';
  const text = 'Test policy with a disclosed retention period.';
  const hash = sha256Text(text);
  const company = await db.company.create({ data: { name: 'QA evidence', slug: 'qa-evidence', industry: 'FinTech', website: 'https://qa.example' } });
  const policy = await db.policy.create({ data: { companyId: company.id, name: 'Privacy', type: 'privacy', jurisdiction: 'EU',
    url: source, currentText: text, currentHash: hash, ingestionMethod: 'direct', dataStatus: 'Available' } });
  const batch = await db.sourceOnboardingBatch.create({ data: { label: 'Review private baseline', actorRole: 'admin' } });
  const item = await db.sourceOnboardingItem.create({ data: { batchId: batch.id, rowNumber: 2, stage: 'QaReview', companyId: company.id,
    companyName: company.name, companySlug: company.slug, website: company.website, industry: company.industry, policyName: policy.name,
    policyType: policy.type, policyUrl: source, policyId: policy.id } });
  const path = '/api/admin/source-onboarding/' + item.id;
  const act = async (action: string) => PATCH(await operatorRequest(path, 'PATCH', { action }), { params: Promise.resolve({ itemId: item.id }) });

  expect(await (await act('run-qa')).json()).toMatchObject({ qa: { status: 'Fail' } });
  const snapshot = await db.policySnapshot.create({ data: { policyId: policy.id, version: 1, text, hash } });
  const log = await db.policyCheckLog.create({ data: { policyId: policy.id, source: 'direct', status: 'Available',
    textLength: text.length, finalUrl: source, textHash: hash } });
  expect(await (await act('run-qa')).json()).toMatchObject({ qa: { status: 'Pass' } });
  await db.policyCheckLog.update({ where: { id: log.id }, data: { textHash: sha256Text('different revision') } });
  expect((await act('publish')).status).toBe(409);
  expect(await db.sourceOnboardingItem.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ stage: 'QaReview', qaStatus: 'Fail' });
  expect(await db.policySnapshot.findUniqueOrThrow({ where: { id: snapshot.id } })).toMatchObject({ publicEvidence: false });
  await db.policyCheckLog.update({ where: { id: log.id }, data: { textHash: hash } });
  expect(await (await act('run-qa')).json()).toMatchObject({ qa: { status: 'Pass' } });
  expect((await act('publish')).status).toBe(200);
  expect(await db.policySnapshot.findUniqueOrThrow({ where: { id: snapshot.id } })).toMatchObject({ publicEvidence: true });
  expect((await act('hold')).status).toBe(200);
  expect(await db.policySnapshot.findUniqueOrThrow({ where: { id: snapshot.id } })).toMatchObject({ publicEvidence: false });
  expect((await act('reject-publication')).status).toBe(200);
  expect(await db.sourceOnboardingItem.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ stage: 'Rejected', publicationDecision: 'Rejected', decisionByRole: 'admin' });
  const audit = await db.adminReviewLog.findMany({ where: { targetId: item.id } });
  expect(audit.map(row => row.action)).toEqual(expect.arrayContaining(['source_onboarding_publication_revalidation_failed',
    'source_onboarding_published', 'source_onboarding_held', 'source_onboarding_publication_rejected']));
});

it('isolates failed rows in a mixed batch and preserves existing company and policy identities', async () => {
  const db = catalog.client;
  const path = '/api/admin/source-onboarding';
  const company = await db.company.create({ data: { name: 'Registered', slug: 'registered', industry: 'FinTech', website: 'https://registered.example' } });
  await db.policy.create({ data: { companyId: company.id, name: 'Privacy', type: 'privacy', jurisdiction: 'EU', url: company.website + '/privacy', currentText: '', currentHash: '' } });
  const header = 'companyName,companySlug,industry,website,policyName,policyType,policyUrl,jurisdiction';
  const text = [header,
    'Registered,registered,FinTech,https://registered.example,Privacy,privacy,https://registered.example/privacy,EU',
    'Different,registered,FinTech,https://registered.example,Terms,terms,https://registered.example/terms,EU',
    'Registered,another-slug,FinTech,https://registered.example,Privacy,privacy,https://registered.example/privacy,UK',
    'Valid Import,valid-import,FinTech,https://valid.example,Terms,terms,https://valid.example/terms,EU',
    'Invalid Import,invalid-import,FinTech,https://invalid.example,Unknown,not-a-type,https://invalid.example/unknown,Unknown',
  ].join('\n');
  const saved = await POST(await operatorRequest(path, 'POST', { text }));
  expect(saved.status).toBe(201);
  const { batch } = await saved.json();
  expect(batch).toMatchObject({ totalItems: 5, failedItems: 4 });
  const rows = await db.sourceOnboardingItem.findMany({ where: { batchId: batch.id }, orderBy: { rowNumber: 'asc' } });
  expect(rows.map(row => row.stage)).toEqual(['Failed', 'Failed', 'Failed', 'Proposed', 'Failed']);
  expect(rows[0].error).toContain('already configured');
  expect(rows[1].error).toContain('slug is already used');
  expect(rows[2].error).toContain('already exists with slug');
  expect(await db.company.count({ where: { id: company.id, slug: company.slug, name: company.name } })).toBe(1);
});
