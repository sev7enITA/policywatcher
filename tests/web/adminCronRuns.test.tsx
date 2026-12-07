import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import CronManagerPage from '@/app/admin/cron/page';
import { renderPage } from './render';

const date = '2026-03-01T10:00:00Z';
const baseline = { id: 'archive', name: 'Example Archive', slug: 'archive', industry: 'Publishing', policies: [
  { id: 'terms', currentHash: 'e'.repeat(64), lastSuccessfulCheckDate: date, dataStatus: 'Available', _count: { snapshots: 1 } },
] };
const base = { channels: { stable: true, preview: true, compare: true }, channelRuns: [], isRunning: false, startedAt: null, lastCompletedAt: null,
  lastResult: null, lastError: null, progressTotal: 0, progressCurrent: 0, progressLog: [], progressActivity: '' };

afterEach(() => vi.restoreAllMocks());

it('reconciles retries with the same request key while keeping a company-scoped comparison private', async () => {
  const submitted: Array<{ requestKey: string; channel: string; notificationMode: string; companySlug: string; limit: number }> = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, opts) => {
    if (url === '/api/admin/companies') return Response.json({ companies: [baseline] });
    if (opts?.method !== 'POST') return Response.json(base);
    submitted.push(JSON.parse(String(opts.body)));
    return submitted.length === 1 ? Response.json({ error: 'stable_scan_active' }, { status: 409 }) : Response.json({ accepted: true });
  });
  renderPage(<CronManagerPage />);
  await page.getByRole('button', { name: /Example Archive/ }).click();
  await page.getByRole('combobox', { name: /^Scan engine/ }).selectOptions('preview');
  await page.getByRole('checkbox', { name: /Compare stable and preview/ }).click();
  await page.getByRole('spinbutton', { name: /^Maximum policies/ }).fill('3');
  const launch = page.getByRole('button', { name: 'Run private extraction comparison' });
  await launch.click();
  await expect.element(page.getByText('The stable scan is still active. Wait for it to finish before starting Preview.')).toBeVisible();
  await launch.click();
  await expect.element(page.getByText(/Private comparison run accepted/)).toBeVisible();
  expect(submitted).toHaveLength(2);
  expect(submitted[0]).toEqual({ requestKey: expect.any(String), channel: 'compare', companySlug: 'archive', notificationMode: 'silent', limit: 3 });
  expect(submitted[1]).toEqual(submitted[0]);
});

it('preserves extraction differences and missing captures in the downloaded comparison report', async () => {
  const run = { id: 'local-run', channel: 'compare', status: 'completed', createdAt: date, selected: 2 };
  const report = {
    metadata: { channel: 'compare' }, runId: run.id, status: 'completed', selected: 2, boundary: 'Fixture compares extractor output.',
    comparisonCounts: { policyRows: 2, different: 1, identicalUnqualified: 0, pending: 0, unavailable: 1 },
    rows: [
      { taskId: 'one', sourceUrl: 'https://archive.example/terms', status: 'completed', reasons: [], comparison: {
        stable: { chars: 10 }, preview: { chars: 20 }, identicalText: false, differences: [{ side: 'preview', text: 'Example passage.', truncated: false }], differencesTruncated: false } },
      { taskId: 'two', sourceUrl: 'https://archive.example/other', status: 'failed', reasons: ['unavailable'], comparison: null, comparisonState: 'unavailable' },
    ],
  };
  let reads = 0;
  vi.spyOn(window, 'fetch').mockImplementation(async url => {
    if (url === '/api/admin/companies') return Response.json({ companies: [] });
    if (String(url).includes('?channelRunId=')) return ++reads === 1 ? Response.json({}, { status: 503 }) : Response.json(report);
    return Response.json({ ...base, channelRuns: [run] });
  });
  const blobs: Blob[] = [];
  vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => { if (blob instanceof Blob) blobs.push(blob); return 'blob:local-report'; });
  const filenames: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { filenames.push(this.download); });
  renderPage(<CronManagerPage />);
  const open = page.getByRole('button', { name: 'View comparison report' });
  await open.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('The report is unavailable.');
  await open.click();
  const region = page.getByRole('region', { name: 'Private scan report' });
  await expect.element(region.getByText(/2 policy rows: 1 different/)).toBeVisible();
  await region.getByText('Inspect differences').click();
  await expect.element(region.getByText(/Example passage/)).toBeVisible();
  await expect.element(region.getByText('Comparison unavailable; no fallback performed')).toBeVisible();
  await region.getByRole('button', { name: 'Export report JSON' }).click();
  expect(filenames).toEqual(['policywatcher-local-run.json']);
  expect(JSON.parse(await blobs[0].text())).toEqual(report);
});

it('shows the recorded fallback and distinguishes accepted evidence from an incomplete capture', async () => {
  const details = [{ company: 'Archive', policy: 'Terms', jurisdiction: 'EU', status: 'Unchanged', source: 'rendered', retrievalKeyId: 'terms',
    acquisitionMode: 'deduplicated', diagnostics: [{ source: 'direct', status: 'failed', httpStatus: 503, reason: 'Source unavailable' },
      { source: 'rendered', status: 'ok', httpStatus: 200 }] },
    { company: 'Archive', policy: 'Privacy', jurisdiction: 'EU', status: 'Partial', source: 'wayback', diagnostics: [{ source: 'wayback', status: 'partial' }] }];
  vi.spyOn(window, 'fetch').mockImplementation(async url => url === '/api/admin/companies' ? Response.json({ companies: [baseline] }) :
    Response.json({ ...base, lastCompletedAt: date, lastResult: { selected: 2, checked: 1, partial: 1, details }, progressLog: ['Starting scan.', 'Source unavailable', 'Scan complete.'] }));
  renderPage(<CronManagerPage />);
  await expect.element(page.getByRole('heading', { name: 'Stable Scan Log' })).toBeVisible();
  const terms = page.getByRole('row').filter({ hasText: 'Terms' });
  await expect.element(terms.getByText('Escalated to Renderer')).toBeVisible();
  await expect.element(terms.getByText('Accepted evidence')).toBeVisible();
  await expect.element(terms.getByText('acq:terms / deduplicated')).toBeVisible();
  const privacy = page.getByRole('row').filter({ hasText: 'Privacy' });
  await expect.element(privacy.getByText('Incomplete capture; suspended pending review')).toBeVisible();
});
