import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import DatasetQualityPage from '@/app/admin/dataset-quality/page';
import { renderPage } from './render';

const first = { id: 'one', issueKey: 'receipt', severity: 'warning', area: 'Policies', entityType: 'policy', entityId: 'terms', label: 'Receipt coverage',
  detail: 'Check the archived source.', action: 'Inspect the receipt', reviewStatus: 'open', reviewReason: '' };
const second = { ...first, id: 'two', issueKey: 'schema', severity: 'critical', area: 'Schema', label: 'Absent migration', detail: 'Schema requires repair.', action: 'Inspect the migration.' };
const router = { bfcacheId: 'dataset-test', back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };
function mountQuality() {
  renderPage(<AppRouterContext.Provider value={router}><DatasetQualityPage /></AppRouterContext.Provider>);
}

afterEach(() => vi.restoreAllMocks());

it('retains the issue list after an invalid ignore, preserves a rejected rationale and exports the matching decision', async () => {
  const local = { ...first };
  const writes: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, opts) => {
    if (String(url).includes('metricsOnly')) return Response.json({}, { status: 503 });
    if (opts?.method === 'PATCH') {
      const body = JSON.parse(String(opts.body));
      writes.push(body);
      if (writes.length === 1) return Response.json({ error: 'Concurrent review.' }, { status: 409 });
      local.reviewStatus = body.status;
      local.reviewReason = body.reason;
      return Response.json({ ok: true });
    }
    return Response.json({ role: 'admin', generatedAt: '2026-03-01T10:00:00Z', issues: [local, second], checks: [], areaSummary: [{ area: 'Policies', count: 1 }, { area: 'Schema', count: 1 }],
      summary: { status: 'fail', qualityScore: 50, companies: 1, policies: 1, snapshots: 1, changes: 1, subscribers: 0, activeSubscribers: 0, checkLogs: 1, policiesWithCheckLogs: 1,
        criticalIssues: 1, warningIssues: 1, infoIssues: 0, returnedIssues: 2, maxIssuesReturned: 2, openIssues: 2, reviewedIssues: 0, ignoredIssues: 0, stalePolicies: 0, hashFailures: 0,
        kpiCoveragePct: 0, regionCoveragePct: 0, regionValidityPct: 0, jsonCoveragePct: 0, latestChangeAt: null, latestPolicyUpdateAt: null } });
  });
  const blobs: Blob[] = [];
  vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => { if (blob instanceof Blob) blobs.push(blob); return 'blob:local-qa'; });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  mountQuality();
  const search = page.getByPlaceholder('Search issues...');
  await page.getByRole('combobox').filter({ has: page.getByRole('option', { name: 'All statuses' }) }).selectOptions('all');
  await search.fill('receipt');
  const ignore = page.getByRole('button', { name: 'Ignore with reason' });
  await ignore.click();
  await expect.element(page.getByText('Ignoring an issue requires a reason.')).toBeVisible();
  expect(writes).toEqual([]);
  const reason = 'Reviewed the fixture "receipt", valid until renewal.';
  const note = page.getByPlaceholder('Reason for ignore...');
  await expect.element(note).toBeVisible();
  await note.fill(reason);
  await ignore.click();
  await expect.element(page.getByText('Concurrent review.')).toBeVisible();
  await expect.element(note).toHaveValue(reason);
  await ignore.click();
  await expect.element(ignore).toBeDisabled();
  await page.getByRole('button', { name: 'CSV' }).click();
  const csv = await blobs[0].text();
  expect(csv).toContain('"receipt","warning","ignored","Policies"');
  expect(csv).toContain('"Reviewed the fixture ""receipt"", valid until renewal."');
  expect(csv).not.toContain('Absent migration');
  expect(writes).toEqual(Array(2).fill({ issueKey: first.issueKey, status: 'ignored', reason, issue: first }));
});
