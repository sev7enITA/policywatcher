import { buildRiskTrendResponse } from '@/lib/riskTrends';
import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import ComplianceGauge from '@/components/charts/ComplianceGauge';
import RegionHeatMap from '@/components/charts/RegionHeatMap';
import RiskTrendPanel from '@/components/charts/RiskTrendPanel';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it.each([
  { lang: 'en' as const, label: 'View data table', risk: 'High Risk', score: 8.5 },
  { lang: 'it' as const, label: 'Mostra tabella dati', risk: 'Rischio Alto', score: 10 },
])('makes the displayed $lang score and rating available as exact values', async ({ lang, label, risk, score }) => {
  renderPage(<ComplianceGauge score={score} riskLevel="High" lang={lang} />);
  await page.getByText(label, { exact: true }).click();
  const table = page.getByRole('table');
  await expect.element(table.getByRole('cell', { name: score.toFixed(1) + '/10' })).toBeVisible();
  await expect.element(table.getByRole('cell', { name: risk })).toBeVisible();
});

it('carries the selected region and audience into the localized explanation and exact values', async () => {
  const onCellSelect = vi.fn();
  const impacts = [{ id: 'eu', region: 'EU' as const, perspective: 'Individual' as const, riskLevel: 'Medium' as const,
    impactAnalysisEn: 'Applies to personal EU accounts.', impactAnalysisIt: 'Si applica agli account personali UE.' }];
  renderPage(<RegionHeatMap regionImpacts={impacts} lang="it" onCellSelect={onCellSelect} />);
  await page.getByRole('button', { name: 'EU, Privato: Medio' }).click();
  expect(onCellSelect).toHaveBeenCalledWith('EU', 'Individual');
  await expect.element(page.getByText(impacts[0].impactAnalysisIt, { exact: true }).first()).toBeVisible();
  await page.getByText('Mostra tabella dati', { exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: impacts[0].impactAnalysisIt });
  await expect.element(row.getByRole('cell', { name: 'Privato' })).toBeVisible();
  await expect.element(row.getByRole('cell', { name: 'Medio' })).toBeVisible();
});

it('requests company-scoped trend history and distinguishes an empty series', async () => {
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({ points: [], summary: null }));
  renderPage(<RiskTrendPanel companyId="paper-mill" lang="en" />);
  await expect.element(page.getByText('No historical data yet. Run a scan to start tracking.')).toBeVisible();
  const endpoint = new URL(String(request.mock.calls[0][0]), location.origin);
  expect(endpoint.pathname).toBe('/api/trends');
  expect(endpoint.searchParams.get('companyId')).toBe('paper-mill');
});

it('renders individual snapshot versions and distinguishes a score increase from the average', async () => {
  const values = buildRiskTrendResponse([4, 8].map((score, index) => ({
    createdAt: '2026-10-' + (12 + index) + 'T10:00:00Z', overallScore: score, overallRisk: index ? 'High' : 'Medium',
    newSnapshot: { version: 7 + index }, policy: { name: 'Privacy policy', company: { name: 'Magnolia Press' } },
  })));
  vi.spyOn(window, 'fetch').mockResolvedValue(Response.json(values));
  renderPage(<RiskTrendPanel industry="Publishing" lang="en" />);
  await expect.element(page.getByText('8/10', { exact: true }).first()).toBeVisible();
  await expect.element(page.getByText('6/10', { exact: true }).first()).toBeVisible();
  await expect.element(page.getByText('+4', { exact: true })).toBeVisible();
  await page.getByText('View data table', { exact: true }).click();
  const table = page.getByRole('table');
  await expect.element(table).toHaveTextContent('Magnolia Press');
  await expect.element(table).toHaveTextContent('Privacy policy');
  await expect.element(table).toHaveTextContent('8');
});
