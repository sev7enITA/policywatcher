import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import AdminDashboardPage from '@/app/admin/page';
import ProductionVerificationPage from '@/app/admin/production-verification/page';
import { buildUnavailableAdminActionCenter } from '@/lib/adminActionCenter';
import { buildUnavailablePublicationReadiness } from '@/lib/publicationReadiness';
import { emptyPressMetricCounts } from '@/lib/pressMetrics';
import { renderPage } from './render';

const date = '2026-03-01T10:00:00Z';
const actionCenter = buildUnavailableAdminActionCenter(date);
const publicationReadiness = buildUnavailablePublicationReadiness(date);
afterEach(() => vi.restoreAllMocks());

it('shows bounded source and system evidence to an auditor when optional press metrics are unavailable', async () => {
  const counts = emptyPressMetricCounts();
  vi.spyOn(window, 'fetch').mockImplementation(async url => url === '/api/admin/metrics' ? Response.json({
    role: 'auditor', actionCenter, publicationReadiness, timestamp: date,
    system: { nodeVersion: 'v22', nodeEnv: 'test', dbPath: 'fixture', dbExists: true, dbSizeBytes: 2048, environmentReadiness: { configuredCount: 1, expectedCount: 3 } },
    data: { companies: 1, policies: 2, snapshots: 1, changes: 1, subscribers: 0, lastChangeAt: date, riskDistribution: { High: 2 },
      sourceReliability: { available: true, uniqueRetrievalKeys: 2, publicEvidencePolicies: 0, withheldPolicies: 2, openRemediationIssues: 1, lastScanStatus: null, lastScanAt: null },
      pressNewsroom: { available: false, allTime: counts, trailing30Days: counts, trailingWindowStartedAt: date, boundary: 'Unavailable.' } },
  }) : Response.json({}, { status: 503 }));
  renderPage(<AdminDashboardPage />);
  await expect.element(page.getByRole('heading', { name: /Evidence review dashboard/ })).toBeVisible();
  await expect.element(page.getByRole('region', { name: 'System status evidence' })).toHaveTextContent('2.0 KB');
  await expect.element(page.getByText('1 / 3 configured')).toBeVisible();
  await expect.element(page.getByText(/Public surfaces remain empty until/)).toBeVisible();
  await expect.element(page.getByRole('link', { name: 'Verify press signals' })).toHaveAttribute('href', '/admin/outreach');
  await expect.element(page.getByRole('link', { name: 'Run source scan' })).not.toBeInTheDocument();
  await page.getByRole('group').filter({ hasText: 'Policy changes grouped by current overall risk' }).getByText('Open text table equivalent').click();
  await expect.element(page.getByRole('row').filter({ hasText: 'High Risk' }).getByRole('cell', { name: '2' })).toBeVisible();
});

it('preserves the independent read-only consoles when the primary metrics response contains a bounded failure', async () => {
  vi.spyOn(window, 'fetch').mockImplementation(async url => url === '/api/admin/metrics' ?
    Response.json({ role: 'auditor', error: 'Metrics unavailable.', actionCenter, publicationReadiness }, { status: 503 }) : Response.json({}, { status: 503 }));
  renderPage(<AdminDashboardPage />);
  await expect.element(page.getByRole('heading', { name: 'Operational Action Center' })).toBeVisible();
  await expect.element(page.getByRole('heading', { name: 'Module status' })).toBeVisible();
  await expect.element(page.getByRole('heading', { name: 'Database metrics unavailable' })).toBeVisible();
  await expect.element(page.getByRole('heading', { name: 'System Status' })).not.toBeInTheDocument();
});

it('renders sanitized verification observations after a failed read and redirects an expired verification session', async () => {
  const router = { bfcacheId: 'snapshot-test', back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };
  const report = { role: 'auditor', status: 'attention', summary: { passed: 0, attention: 1, unavailable: 0, external: 0 }, checkedAt: date, release: 'fixture',
    checks: [{ id: 'database', category: 'database', title: 'Schema readiness', state: 'attention', observed: 'One missing migration', expected: 'Migration ledger complete', boundary: 'Read-only data' }], boundary: 'Fixture response only.' };
  const source = vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json(report)).mockResolvedValueOnce(Response.json({}, { status: 401 }));
  renderPage(<AppRouterContext.Provider value={router}><ProductionVerificationPage /></AppRouterContext.Provider>);
  await expect.element(page.getByText('Verification endpoint returned HTTP 503.')).toBeVisible();
  const refresh = page.getByRole('button', { name: 'Run verification' });
  await refresh.click();
  const check = page.getByRole('region', { name: 'Production verification checks' });
  await expect.element(check.getByRole('heading', { name: 'Schema readiness' })).toBeVisible();
  await expect.element(check).toHaveTextContent('One missing migration');
  await expect.element(check).toHaveTextContent('Read-only data');
  await refresh.click();
  await expect.poll(() => router.push.mock.calls).toEqual([['/admin/login']]);
  expect(source.mock.calls.every(([url]) => url === '/api/admin/production-verification')).toBe(true);
});
