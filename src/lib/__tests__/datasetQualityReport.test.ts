import { createHash } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({
  session: vi.fn(), companies: vi.fn(), subscribers: vi.fn(), reviews: vi.fn(),
  findReview: vi.fn(), saveReview: vi.fn(), audit: vi.fn(),
}));

vi.mock('@/lib/adminAuth', () => ({ getSession: store.session }));
vi.mock('@/lib/db', () => ({
  db: {
    company: { findMany: store.companies },
    subscriber: { findMany: store.subscribers },
    datasetQaIssueReview: { findMany: store.reviews, findUnique: store.findReview, upsert: store.saveReview },
    adminReviewLog: { create: store.audit },
  },
}));

import { GET, PATCH } from '@/app/api/admin/dataset-quality/route';

const endpoint = 'https://example.test/api/admin/dataset-quality';
const now = new Date('2026-07-12T12:00:00Z');
const text = 'We keep account information for the duration of the service. '.repeat(12);
const hash = createHash('sha256').update(text).digest('hex');

function verifiedPolicy() {
  return {
    id: 'policy-1', name: 'Privacy policy', url: 'https://example.com/privacy', jurisdiction: 'Global',
    currentText: text, currentHash: hash, updatedAt: now, dataStatus: 'Available', ingestionMethod: 'direct',
    lastCheckDate: now, lastSuccessfulCheckDate: now,
    snapshots: [{ id: 'snap-1', version: 1, text, hash, createdAt: now, publicEvidence: true }],
    changes: [],
    checkLogs: [{ id: 'log-1', checkedAt: now, source: 'direct', status: 'Available', textHash: hash,
      textLength: text.length, httpStatus: 200, finalUrl: 'https://example.com/privacy', archiveTimestamp: null, reason: null }],
  };
}

function withPolicy(policy: object) {
  store.companies.mockResolvedValue([{ id: 'company-1', slug: 'example', name: 'Example', policies: [policy] }]);
}

async function report() {
  const response = await GET(new NextRequest(endpoint));
  expect(response.status).toBe(200);
  return response.json();
}

function review(body: object) {
  return PATCH(new NextRequest(endpoint, { method: 'PATCH', body: JSON.stringify(body) }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(now);
  store.session.mockReturnValue({ valid: true, role: 'auditor' });
  store.companies.mockResolvedValue([]);
  store.subscribers.mockResolvedValue([]);
  store.reviews.mockResolvedValue([]);
});

afterEach(() => vi.useRealTimers());

describe('dataset QA report', () => {
  it('keeps the inventory failure visible when a reviewer ignores an issue', async () => {
    const initial = await report();
    expect(initial.summary).toMatchObject({ status: 'fail', criticalIssues: 2, openIssues: 2 });
    const issue = initial.issues.find((item: { label: string }) => item.label === 'No policies found');
    store.reviews.mockResolvedValue([{ issueKey: issue.issueKey, status: 'ignored', reason: 'Scheduled import',
      reviewedByRole: 'admin', updatedAt: now }]);

    const updated = await report();
    expect(updated.summary).toMatchObject({ status: 'fail', criticalIssues: 2, openIssues: 1, ignoredIssues: 1 });
    expect(updated.issues).toContainEqual(expect.objectContaining({
      issueKey: issue.issueKey, reviewStatus: 'ignored', reviewReason: 'Scheduled import', reviewedAt: now.toISOString(),
    }));
  });

  it('recognises a verified live baseline even before a policy changes', async () => {
    withPolicy(verifiedPolicy());
    const { checks, issues, summary } = await report();
    expect(summary).toMatchObject({ policies: 1, changes: 0, hashFailures: 0, stalePolicies: 0, criticalIssues: 0 });
    for (const id of ['source-evidence', 'freshness', 'hash-integrity']) {
      expect(checks).toContainEqual(expect.objectContaining({ id, status: 'pass' }));
    }
    expect(issues).not.toContainEqual(expect.objectContaining({ label: 'Policy has no AI change analysis' }));
  });

  it('distinguishes hidden captures, archived checks and hash failures from public live evidence', async () => {
    const policy = verifiedPolicy();
    policy.snapshots[0].publicEvidence = false;
    policy.snapshots[0].text = 'Changed after capture';
    policy.checkLogs[0].source = 'wayback';
    withPolicy(policy);
    const { checks, issues, summary } = await report();
    expect(summary).toMatchObject({ status: 'fail', stalePolicies: 1, hashFailures: 1 });
    expect(checks).toContainEqual(expect.objectContaining({ id: 'source-evidence', passed: 0, total: 1 }));
    expect(checks).toContainEqual(expect.objectContaining({ id: 'hash-integrity', passed: 1, total: 2 }));
    expect(issues).toContainEqual(expect.objectContaining({ label: 'Archive retrieval without snapshot timestamp', severity: 'critical' }));
  });

  it('counts valid JSON, assessed KPIs and bilingual region perspectives separately', async () => {
    const analysis = 'Details of the change in the public policy. '.repeat(3);
    const impact = { region: 'EU', perspective: 'Individual', riskLevel: 'Low', impactAnalysisEn: analysis, impactAnalysisIt: analysis };
    const change = {
      id: 'change-1', createdAt: now, publicEvidence: true, overallRisk: 'High', overallScore: 2,
      aiSummaryEn: analysis, aiSummaryIt: analysis, tldrEn: 'New policy', tldrIt: 'Nuova informativa',
      keyPointsJson: '{}', riskReasonsJson: '["Duration changed"]', remediationsJson: '[]',
      kpiDataRetention: 'Retention period disclosed', kpiDataCollection: 'Not assessed',
      regionImpacts: [impact, { ...impact, perspective: 'Enterprise', impactAnalysisIt: '' }],
    };
    withPolicy({ ...verifiedPolicy(), changes: [change] });

    const { issues, summary } = await report();
    expect(summary).toMatchObject({ changes: 1, latestChangeAt: now.toISOString(), kpiCoveragePct: 6.7,
      regionCoveragePct: 33.3, regionValidityPct: 16.7, jsonCoveragePct: 66.7 });
    for (const label of ['Invalid keyPointsJson', 'Empty remediationsJson', 'Incomplete KPI assessment', 'Incomplete regional impact row']) {
      expect(issues).toContainEqual(expect.objectContaining({ entityId: 'change-1', label }));
    }
    expect(issues.filter((issue: { label: string }) => issue.label === 'Missing regional impact')).toHaveLength(4);
  });

  it('flags a stored subscriber address that the subscription endpoint rejects', async () => {
    store.subscribers.mockResolvedValue([{
      id: 'legacy-address', email: 'legacy@.example.test', frequency: 'WEEKLY', unsubscribeToken: null,
      isActive: true, regions: 'EU', industries: 'Other',
    }]);
    const { issues } = await report();
    expect(issues).toContainEqual(expect.objectContaining({ label: 'Invalid subscriber email', entityId: 'legacy-address' }));
  });

  it('caps the review list while preserving totals and masking subscriber addresses', async () => {
    store.subscribers.mockResolvedValue(Array.from({ length: 260 }, (_, index) => ({
      id: String(index), email: 'alice' + index + '@example.test', frequency: 'WEEKLY', unsubscribeToken: null,
      isActive: true, regions: 'EU', industries: 'Other',
    })));
    const { summary, issues } = await report();
    expect(summary).toMatchObject({ criticalIssues: 262, returnedIssues: 250, subscribers: 260, activeSubscribers: 260 });
    expect(issues).toHaveLength(250);
    expect(issues).toContainEqual(expect.objectContaining({ label: 'Missing unsubscribe token',
      detail: 'al***@example.test has no usable unsubscribe token.' }));
    expect(JSON.stringify(issues)).not.toContain('alice0@example.test');
  });
});

describe('dataset QA review decisions', () => {
  it.each([
    ['missing JSON object', 'null', 400],
    ['oversized body', JSON.stringify({ reason: 'a'.repeat(32768) }), 413],
    ['overlong issue key', JSON.stringify({ issueKey: 'b'.repeat(65), status: 'open' }), 400],
    ['invalid issue details', JSON.stringify({ issueKey: 'c'.repeat(24), status: 'open', issue: [] }), 400],
  ] as const)('rejects %s before accessing review storage', async (_label, payload, status) => {
    store.session.mockReturnValue({ valid: true, role: 'admin' });
    const response = await PATCH(new NextRequest(endpoint, { method: 'PATCH', body: payload }));
    expect(response.status).toBe(status);
    expect(store.findReview).not.toHaveBeenCalled();
    expect(store.saveReview).not.toHaveBeenCalled();
    expect(store.audit).not.toHaveBeenCalled();
  });

  it('requires a reason to ignore a reported issue, then records the decision and the audit transition', async () => {
    const [issue] = (await report()).issues;
    store.session.mockReturnValue({ valid: true, role: 'admin' });
    const base = { issueKey: issue.issueKey, issue, status: 'ignored' };
    expect((await review({ ...base, reason: '  ' })).status).toBe(400);
    expect(store.saveReview).not.toHaveBeenCalled();
    expect(store.audit).not.toHaveBeenCalled();

    store.findReview.mockResolvedValue({ status: 'reviewed', reason: 'Investigated' });
    store.saveReview.mockResolvedValue({ status: 'ignored', reviewedByRole: 'admin', updatedAt: now });
    const response = await review({ ...base, reason: '  Awaiting import  ' });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ issueKey: issue.issueKey, status: 'ignored', reviewedByRole: 'admin' });
    expect(store.saveReview).toHaveBeenCalledWith(expect.objectContaining({
      update: expect.objectContaining({ status: 'ignored', label: issue.label, reason: 'Awaiting import' }),
    }));
    expect(store.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ actorRole: 'admin', targetId: issue.issueKey,
      oldValue: 'reviewed', newValue: 'ignored', note: 'Awaiting import' }) });
  });

  it('clears the stored reason and logs the prior state when reopening an issue', async () => {
    const [issue] = (await report()).issues;
    store.session.mockReturnValue({ valid: true, role: 'admin' });
    store.findReview.mockResolvedValue({ status: 'ignored', reason: 'Awaiting import' });
    store.saveReview.mockResolvedValue({ status: 'open', reviewedByRole: 'admin', updatedAt: now });
    expect((await review({ issueKey: issue.issueKey, status: 'open' })).status).toBe(200);
    expect(store.saveReview).toHaveBeenCalledWith(expect.objectContaining({
      update: expect.objectContaining({ status: 'open', reason: null }),
    }));
    expect(store.audit).toHaveBeenCalledWith({ data: expect.objectContaining({ targetId: issue.issueKey,
      oldValue: 'ignored', newValue: 'open', note: 'Issue reopened for review.' }) });
  });
});

it('points operators to the affected records for imported URL, jurisdiction and evidence anomalies', async () => {
  const base = verifiedPolicy();
  const profile = (id: string, url: string, jurisdiction = 'Global') => ({
    ...base, id, url, jurisdiction, snapshots: [{ ...base.snapshots[0], id: id + '-snapshot' }],
  });
  const primary = profile('global', 'https://policy.example/de/terms');
  store.companies.mockResolvedValue([
    { id: 'one', slug: 'legal', name: 'Official', policies: [
      primary, profile('duplicate', primary.url), profile('italian', 'https://portal.example/it/privacy', 'EU'),
      profile('literal', 'unparseable'), profile('unexpected-scheme', 'ftp://archive.example/policy'),
      profile('local', 'http://localhost/manual'), profile('private', 'http://192.168.10.1/test'),
    ] },
    { id: 'two', slug: 'LEGAL', name: 'Duplicate Slug', policies: [] },
  ]);
  const { issues } = await report();
  for (const [entityId, label] of [['two', 'Duplicate company slug ignoring case'], ['duplicate', 'Duplicate policy URL'],
    ['global', 'Global source uses a regional URL'], ['italian', 'Localized source for market-level policy'],
    ...['literal', 'unexpected-scheme', 'local', 'private'].map(id => [id, 'Invalid policy URL'])]) {
    expect(issues).toContainEqual(expect.objectContaining({ entityId, label }));
  }
});

it('flags inconsistent clocks, missing revisions, implausible change scores and degraded capture logs', async () => {
  const base = verifiedPolicy();
  const change = { id: 'broken-analysis', createdAt: now, publicEvidence: true, overallRisk: 'Pending', overallScore: 90,
    aiSummaryEn: '', aiSummaryIt: '', tldrEn: null, tldrIt: null, keyPointsJson: '{', riskReasonsJson: null, remediationsJson: null, regionImpacts: [] };
  withPolicy({ ...base, currentText: 'Short changed text', lastSuccessfulCheckDate: new Date(now.getTime() + 60_000),
    snapshots: [{ ...base.snapshots[0], version: 3 }], checkLogs: [{ ...base.checkLogs[0], textLength: 200_000 }], changes: [change] });
  const { issues } = await report();
  for (const label of ['Successful check timestamp is after last check', 'Snapshot version gap', 'Current policy hash mismatch',
    'Available source appears truncated at storage cap', 'Invalid risk score or label', 'AI summary is missing or too short', 'TL;DR is incomplete']) {
    expect(issues).toContainEqual(expect.objectContaining({ label }));
  }
});

it('separates missing evidence from invalid status and keeps incomplete subscriber data out of issue details', async () => {
  const base = verifiedPolicy();
  store.companies.mockResolvedValue([{ id: 'import', slug: 'import', name: 'Import', policies: [
    { ...base, id: 'unverified', dataStatus: 'Unknown', ingestionMethod: 'Seeded', lastCheckDate: null, snapshots: [], checkLogs: [] },
    { ...base, id: 'partial', dataStatus: 'Partial', checkLogs: [{ ...base.checkLogs[0], status: 'Invalid' }] },
  ] }]);
  store.subscribers.mockResolvedValue([{ id: 'incomplete', email: 'legacy-import', unsubscribeToken: null,
    isActive: true, frequency: 'batch', regions: 'unknown', industries: 'unknown' }]);
  const { issues } = await report();
  for (const label of ['Invalid Dataset QA status', 'Seeded record is not source-verified', 'Missing last check timestamp',
    'Missing check log', 'Policy has no snapshots', 'Policy status is Partial', 'Invalid check-log status', 'Latest check log does not match policy status',
    'Invalid subscriber email', 'Invalid subscriber frequency', 'Invalid subscriber regions', 'Invalid subscriber industries']) {
    expect(issues).toContainEqual(expect.objectContaining({ label }));
  }
  expect(JSON.stringify(issues)).not.toContain('legacy-import');
});
