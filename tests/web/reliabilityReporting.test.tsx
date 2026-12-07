import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import SourceReliabilityPage from '@/app/admin/source-reliability/page';
import OutreachPage from '@/app/admin/outreach/page';
import ObservatoryPage from '@/app/observatory/page';
import { emptyPressMetricCounts } from '@/lib/pressMetrics';
import { renderPage } from './render';

const router = { bfcacheId: 'reporting', back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };
afterEach(() => vi.restoreAllMocks());

it('shows the bounded source remediation window and distinguishes an empty next-action queue', async () => {
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({
    generatedAt: '2026-10-12T10:00:00Z', role: 'auditor', inventory: {
      policyRecords: 2, uniqueRetrievalKeys: 2, duplicateRetrievalGroups: 0, publicEvidencePolicies: 0,
      withheldPolicies: 2, historicalReferences: 1, duplicateGroups: [],
    },
    remediationIssues: [], scanRuns: [], sourceMigrations: [], nextAction: null,
    remediationSummary: { returned: 0, total: 0, limit: 50, counts: { open: 0, watching: 0, recovered: 0, resolved: 0 }, boundary: 'Recent source issues' },
    boundary: 'No eligible public baseline',
  }));
  renderPage(<AppRouterContext.Provider value={router}><SourceReliabilityPage /></AppRouterContext.Provider>);
  await expect.element(page.getByRole('heading', { name: 'Source Remediation Workbench' })).toBeVisible();
  await expect.element(page.getByRole('heading', { name: 'No actionable issue in the returned window' })).toBeVisible();
  await expect.element(page.getByText('Recent source issues Maximum 50 records.')).toBeVisible();
  expect(request.mock.calls[0][0]).toBe('/api/admin/source-reliability');
});

it('presents the aggregate campaign desk to an auditor without recording outreach events', async () => {
  const request = vi.spyOn(window, 'fetch').mockImplementation(async url => String(url).endsWith('/auth')
    ? Response.json({ role: 'auditor' })
    : Response.json({ role: 'auditor', data: { pressNewsroom: { available: true, allTime: emptyPressMetricCounts(),
      trailing30Days: emptyPressMetricCounts(), trailingWindowStartedAt: '2026-10-12T10:00:00Z', boundary: 'Counts only' } } }));
  renderPage(<AppRouterContext.Provider value={router}><OutreachPage /></AppRouterContext.Provider>);
  await expect.element(page.getByRole('heading', { name: 'Press Outreach Desk' })).toBeVisible();
  await expect.element(page.getByRole('table', { name: 'Aggregate campaign events' })).toBeVisible();
  expect(request.mock.calls.every(([, options]) => !options?.method || options.method === 'GET')).toBe(true);
});

it('connects the observatory to source references and limits the watchlist by scope', async () => {
  renderPage(<ObservatoryPage />);
  await expect.element(page.getByRole('heading', { name: 'Policy, privacy and AI observatory' })).toBeVisible();
  const officialLinks = Array.from(document.querySelectorAll('main a[href^="https://"]'));
  expect(officialLinks.length).toBeGreaterThan(1);
  expect(officialLinks.some(link => new URL(link.getAttribute('href')!).hostname.endsWith('europa.eu'))).toBe(true);
  await expect.element(page.getByRole('heading', { name: 'Observatory registry' })).toBeVisible();
  await page.elementLocator(document.querySelector('label[for="filter-privacy"]')!).click();
  expect((document.getElementById('filter-privacy') as HTMLInputElement).checked).toBe(true);
});
