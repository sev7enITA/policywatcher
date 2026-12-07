import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import DatabasePage from '@/app/admin/database/page';
import KpiAuditPage from '@/app/admin/kpi-audit/page';
import DatasetQualityPage from '@/app/admin/dataset-quality/page';
import AccessLogsPage from '@/app/admin/access-logs/page';
import CompaniesPage from '@/app/admin/companies/page';
import SourceOnboardingPage from '@/app/admin/source-onboarding/page';
import { renderPage } from './render';

const router = { bfcacheId: 'test-navigation', back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };
afterEach(() => vi.restoreAllMocks());

it('redirects an expired company-registry session to the login page', async () => {
  vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({}, { status: 401 }));
  renderPage(<AppRouterContext.Provider value={router}><CompaniesPage /></AppRouterContext.Provider>);
  await expect.poll(() => router.push.mock.calls).toContainEqual(['/admin/login']);
});

it('requires the company fields, generates the slug and surfaces a rejected duplicate', async () => {
  const request = vi.spyOn(window, 'fetch').mockImplementation(async (_url, init) => init?.method === 'POST'
    ? Response.json({ error: 'Company already present' }, { status: 409 })
    : Response.json({ companies: [], role: 'admin' }));
  renderPage(<AppRouterContext.Provider value={router}><CompaniesPage /></AppRouterContext.Provider>);
  await page.getByRole('button', { name: 'Add Company', exact: true }).click();
  const submit = page.getByRole('button', { name: 'Create Company + Discover Policies' });
  await submit.click();
  await expect.element(page.getByText('Name, slug, and website are required.')).toBeVisible();
  expect(request).toHaveBeenCalledTimes(1);
  await page.getByPlaceholder('e.g. OpenAI').fill('Magnolia Press');
  await expect.element(page.getByPlaceholder('auto-generated')).toHaveValue('magnolia-press');
  await page.getByPlaceholder('https://example.com').fill('https://magnolia.example');
  await submit.click();
  await expect.element(page.getByText('Company already present')).toBeVisible();
  const [, options] = request.mock.calls[1];
  expect(options?.credentials).toBe('include');
  expect(JSON.parse(String(options?.body))).toMatchObject({ name: 'Magnolia Press', slug: 'magnolia-press' });
});

it('validates a bulk import locally before allowing an explicit commit', async () => {
  const request = vi.spyOn(window, 'fetch').mockImplementation(async (_url, init) => init?.method === 'POST'
    ? Response.json({ error: 'Intake paused by operator' }, { status: 409 })
    : Response.json({ recentBatches: [], batch: null }));
  renderPage(<SourceOnboardingPage />);
  const preview = page.getByRole('button', { name: 'Preview validation' });
  await expect.element(preview).toBeDisabled();
  await page.getByRole('button', { name: 'Load sample' }).click();
  await preview.click();
  await expect.element(page.getByRole('heading', { name: 'Validated import preview' })).toBeVisible();
  await expect.element(page.getByRole('table').getByText('Acme AI')).toBeVisible();
  expect(request).toHaveBeenCalledTimes(1);
  await page.getByRole('button', { name: 'Commit 2 rows' }).click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Intake paused by operator');
  expect(request.mock.calls[1][1]?.method).toBe('POST');
});

it('filters audit rows and restores the list when the operator clears the search', async () => {
  const logs = ['operator-demo', 'second-demo'].map((username, index) => ({
    id: 'public-fixture-' + index, event: 'LOGIN_SUCCESS', username, actorRole: 'admin',
    ipAddress: null, userAgent: null, path: '/admin', method: 'GET', detail: null,
    createdAt: '2026-10-12T10:00:00Z',
  }));
  const request = vi.spyOn(window, 'fetch').mockImplementation(async () => Response.json({
    generatedAt: '2026-10-12T10:00:00Z', count: logs.length, role: 'admin', logs,
  }));
  renderPage(<AppRouterContext.Provider value={router}><AccessLogsPage /></AppRouterContext.Provider>);
  const search = page.getByPlaceholder('Search access events...');
  await expect.element(page.getByRole('cell', { name: 'operator-demo' })).toBeVisible();
  await search.fill('second-demo');
  await expect.element(page.getByRole('cell', { name: 'operator-demo' })).not.toBeInTheDocument();
  await expect.element(page.getByRole('cell', { name: 'second-demo' })).toBeVisible();
  await search.fill('missing');
  await expect.element(page.getByText('No access events found.')).toBeVisible();
  await search.fill('');
  await expect.element(page.getByRole('cell', { name: 'operator-demo' })).toBeVisible();
  expect(request).toHaveBeenCalledTimes(1);
});

it('filters dataset findings, records an explicit review and reloads the updated issue', async () => {
  const issue = { id: 'one', issueKey: 'fixture-key-one', severity: 'warning', area: 'Policies',
    entityType: 'policy', entityId: 'policy-one', label: 'Receipt awaiting review', detail: 'No current retrieval date.',
    action: 'Inspect the source receipt.', reviewStatus: 'open' };
  const writes: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, options) => {
    if (String(url).includes('metricsOnly')) return Response.json({}, { status: 503 });
    if (options?.method === 'PATCH') {
      const body = JSON.parse(String(options.body));
      writes.push(body);
      issue.reviewStatus = body.status;
      return Response.json({ ok: true });
    }
    return Response.json({ role: 'admin', generatedAt: '2026-10-12T10:00:00Z', issues: [issue], checks: [
      { id: 'receipts', label: 'Public retrieval receipts', status: 'warn', passed: 1, total: 2, detail: 'One source needs a current receipt.' },
    ], areaSummary: [{ area: 'Policies', count: 1 }],
    summary: { status: 'warn', qualityScore: 50, companies: 1, policies: 2, snapshots: 1, changes: 1,
      subscribers: 0, activeSubscribers: 0, checkLogs: 1, policiesWithCheckLogs: 1, criticalIssues: 0, warningIssues: 1,
      infoIssues: 0, returnedIssues: 1, maxIssuesReturned: 250, openIssues: issue.reviewStatus === 'open' ? 1 : 0,
      reviewedIssues: issue.reviewStatus === 'reviewed' ? 1 : 0, ignoredIssues: 0, stalePolicies: 0, hashFailures: 0,
      kpiCoveragePct: 0, regionCoveragePct: 0, regionValidityPct: 0, jsonCoveragePct: 0, latestChangeAt: null, latestPolicyUpdateAt: null } });
  });
  renderPage(<AppRouterContext.Provider value={router}><DatasetQualityPage /></AppRouterContext.Provider>);
  const search = page.getByPlaceholder('Search issues...');
  await expect.element(page.getByText('Public retrieval receipts')).toBeVisible();
  await search.fill('absent entry');
  await expect.element(page.getByText('No issues match the current filters.')).toBeVisible();
  await search.fill('Receipt');
  const review = page.getByRole('button', { name: 'Reviewed', exact: true });
  await review.click();
  await expect.poll(() => writes).toMatchObject([{ issueKey: issue.issueKey, status: 'reviewed' }]);
  await expect.element(page.getByText('No issues match the current filters.')).toBeVisible();
});

it('retains the searchable company inventory when the database readiness service is unavailable', async () => {
  const companies = ['Magnolia Press', 'Meadow Cloud'].map((name, i) => ({
    id: 'public-' + i, name, slug: 'public-' + i, industry: 'Publishing', website: 'https://publisher.example',
    logo: '', policies: [], _count: { policies: 0 },
  }));
  const request = vi.spyOn(window, 'fetch').mockImplementation(async url => String(url).endsWith('/companies')
    ? Response.json({ companies, role: 'auditor' })
    : Response.json({ error: 'Readiness temporarily unavailable' }, { status: 503 }));
  renderPage(<AppRouterContext.Provider value={router}><DatabasePage /></AppRouterContext.Provider>);
  const search = page.getByPlaceholder('Search companies by name or industry...');
  await expect.element(page.getByText('Meadow Cloud', { exact: true })).toBeVisible();
  await search.fill('Magnolia');
  await expect.element(page.getByText('Magnolia Press', { exact: true })).toBeVisible();
  await expect.element(page.getByText('Meadow Cloud', { exact: true })).not.toBeInTheDocument();
  expect(new Set(request.mock.calls.map(([url]) => url))).toEqual(new Set(['/api/admin/companies', '/api/admin/database-readiness']));
});

it('filters the KPI matrix without discarding the distinction between assessed and pending rows', async () => {
  const matrix = ['Magnolia Press', 'Meadow Cloud'].map((companyName, i) => ({
    companyName, industry: 'Publishing', overallScore: i ? 4 : null, overallRisk: i ? 'Medium' : null,
    latestPolicyName: 'Privacy policy', lastAnalysis: null, kpiValues: i ? { kpiDataCollection: 'Moderate' } : {},
    kpiEvidence: {}, assessedCount: i, totalKpis: 1, coveragePercent: i * 100, assessmentState: i ? 'complete' : 'pending',
  }));
  const request = vi.spyOn(window, 'fetch').mockImplementation(async () => Response.json({
    matrix, distribution: { kpiDataCollection: { Moderate: 1 } }, kpiFields: ['kpiDataCollection'],
  }));
  renderPage(<AppRouterContext.Provider value={router}><KpiAuditPage /></AppRouterContext.Provider>);
  const search = page.getByPlaceholder('Filter by company name or industry...');
  await search.fill('Magnolia');
  const pending = page.getByRole('row').filter({ hasText: 'Magnolia Press' });
  await expect.element(pending).toHaveTextContent('Pending');
  await expect.element(page.getByRole('row').filter({ hasText: 'Meadow Cloud' })).not.toBeInTheDocument();
  await search.fill('Meadow');
  await expect.element(page.getByRole('row').filter({ hasText: 'Meadow Cloud' })).toHaveTextContent('Moderate');
  expect(request).toHaveBeenCalledTimes(1);
});
