import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import KpiAuditPage from '@/app/admin/kpi-audit/page';
import { buildCompanyKpiAuditRow } from '@/lib/kpiAudit';
import { renderPage } from './render';

function mountAudit() {
  const router = { bfcacheId: 'audit-test', back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };
  renderPage(<AppRouterContext.Provider value={router}><KpiAuditPage /></AppRouterContext.Provider>);
  return router;
}

afterEach(() => vi.restoreAllMocks());

it('shows the latest evidence per KPI, filters companies and restricts columns to the chosen category', async () => {
  const assessed = buildCompanyKpiAuditRow({
    companyId: '1', companyName: 'Sample Archive', industry: 'Publishing', changes: [
      { id: 'later', createdAt: '2026-03-01T10:00:00Z', policyName: 'Training terms', overallRisk: 'High', overallScore: 8, kpiAiTrainingOptOut: 'Not Available' },
      { id: 'earlier', createdAt: '2026-02-01T10:00:00Z', policyName: 'Privacy policy', overallRisk: 'Medium', overallScore: 5, kpiDataCollection: 'Minimal' },
    ],
  });
  const pending = buildCompanyKpiAuditRow({ companyId: '2', companyName: 'Example Arts', industry: 'Art', changes: [] });
  const queries: URLSearchParams[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async url => {
    const query = new URL(String(url), window.location.origin).searchParams;
    queries.push(query);
    const matrix = query.get('jurisdiction') === 'EU' ? [pending] : [assessed, pending];
    return Response.json({ matrix, kpiFields: ['kpiDataCollection', 'kpiAiTrainingOptOut'], distribution: {} });
  });
  mountAudit();
  const assessedRow = page.getByRole('row').filter({ hasText: 'Sample Archive' });
  await expect.element(assessedRow.getByRole('cell', { name: 'Minimal' })).toHaveAttribute('title', expect.stringContaining('Privacy policy'));
  await page.getByRole('button', { name: 'AI Governance' }).click();
  await expect.element(page.getByRole('columnheader', { name: 'Data Collection' })).not.toBeInTheDocument();
  await expect.element(assessedRow.getByRole('cell', { name: 'Not Available' })).toHaveAttribute('title', expect.stringContaining('Training terms'));
  const search = page.getByPlaceholder('Filter by company name or industry...');
  await search.fill('publishing');
  await expect.element(page.getByRole('row').filter({ hasText: 'Example Arts' })).not.toBeInTheDocument();
  await search.fill('no results');
  await expect.element(page.getByRole('cell', { name: 'No audit records match your filters.' })).toBeVisible();
  await search.fill('');
  await page.getByRole('checkbox', { name: 'Terms of service' }).click();
  await page.getByRole('combobox', { name: /^Jurisdiction/ }).selectOptions('EU');
  await expect.element(assessedRow).not.toBeInTheDocument();
  await expect.element(page.getByRole('row').filter({ hasText: 'Example Arts' }).getByRole('cell', { name: 'Not assessed' })).toBeVisible();
  expect(queries.at(-1)?.get('documents')?.split(',')).toEqual(['privacy', 'ai', 'dpa', 'aup', 'community']);
  expect(queries.at(-1)?.get('jurisdiction')).toBe('EU');
});

it('redirects an expired session to admin login', async () => {
  vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({}, { status: 401 }));
  const router = mountAudit();
  await expect.poll(() => router.push.mock.calls).toEqual([['/admin/login']]);
  await expect.element(page.getByRole('table')).not.toBeInTheDocument();
});

it('reports service unavailability before displaying an audit matrix', async () => {
  vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({}, { status: 503 }));
  mountAudit();
  await expect.element(page.getByText('Server returned 503')).toBeVisible();
  await expect.element(page.getByRole('table')).not.toBeInTheDocument();
});
