import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import ExecutiveStudyOutline from '@/app/admin/executive-study/ExecutiveStudyOutline';
import ExecutiveStudyDocument from '@/app/admin/executive-study/ExecutiveStudyDocument';
import type { InternalStudyPayload } from '@/lib/internalExecutiveStudyTypes';
import { renderPage } from './render';

const originalUrl = window.location.href;
const study: InternalStudyPayload = {
  version: 1, researchCutoff: '2026-03-01',
  datasets: {
    market_sizing_scenarios: [{ scenario: 'high', scope: 'TAM', opportunity_eur_m: 1500, fit_share: 'Fixture high case' }],
    financial_scenarios: [{ scenario: 'upside', customers: 42, capital_need_eur_m: 0.75 }],
    sample_cases: [{ label: 'Synthetic observation', score: 17 }],
  },
  chapters: [{ id: 'local_review', body: '## Observations\nA **reviewed** fixture.\n- [Evidence](https://archive.example/receipt)\n- Second observation' }],
  sources: [{ id: 'registry', label: 'Fixture registry', href: 'https://archive.example' }, { id: 'paper', label: 'Fixture publication', path: 'fixture.pdf' }],
  copy: { strings: { heroTitle: 'Synthetic study', explorerTitle: 'Fixture explorer', sourcesTitle: 'Fixture sources', marketTitle: 'Fixture market' },
    scenarioInterpretation: { low: 'Lower case.', base: 'Base case.', high: 'Upper case.' }, recommendationItems: [], thesisItems: [], businessColumns: [], readinessCards: [], methodologyItems: [] },
};
afterEach(() => { vi.restoreAllMocks(); window.history.replaceState(null, '', originalUrl); });

it('keeps recipient context visible while switching the scenario, datasets and source ledger in a synthetic study', async () => {
  renderPage(<ExecutiveStudyDocument study={study} initialScenario="base" access={{ mode: 'investor', recipientLabel: 'Sample reader', expiresAt: new Date('2026-03-08T10:00:00Z') }} />);
  await expect.element(page.getByRole('note', { name: 'Confidentiality notice' })).toHaveTextContent('Sample reader');
  const high = page.getByRole('group', { name: 'Management scenario' }).getByRole('button', { name: /^High/ });
  await high.click();
  await expect.element(high).toHaveAttribute('aria-pressed', 'true');
  await expect.element(page.getByText('Upper case.')).toBeVisible();
  expect(new URL(window.location.href).searchParams.get('scenario')).toBe('high');
  const explorer = page.getByRole('region', { name: /Fixture explorer/ });
  await explorer.getByText('Local Review', { exact: true }).click();
  await expect.element(explorer.getByRole('heading', { name: 'Observations' })).toBeVisible();
  await expect.element(explorer.getByRole('link', { name: /^Evidence/ })).toHaveAttribute('href', 'https://archive.example/receipt');
  await explorer.getByRole('tab', { name: 'Datasets' }).click();
  await explorer.getByPlaceholder('Search datasets').fill('synthetic observation');
  await explorer.getByRole('button', { name: /^Sample Cases/ }).click();
  await expect.element(explorer.getByRole('cell', { name: '17' })).toBeVisible();
  const sources = page.getByRole('region', { name: /Fixture sources/ });
  await sources.getByPlaceholder('Search source ledger').fill('registry');
  await expect.element(sources.getByText('Fixture registry', { exact: true })).toBeVisible();
  await expect.element(sources.getByText('Fixture publication', { exact: true })).not.toBeInTheDocument();
});

it('highlights a section after following the study outline and restores the preceding section on scroll', async () => {
  renderPage(<><ExecutiveStudyOutline /><section id="decision-desk" style={{ height: '120vh' }}>Decision details</section>
    <section id="market" style={{ height: '120vh' }}>Market details</section></>);
  window.scrollTo({ top: 0, behavior: 'instant' });
  const nav = page.getByRole('navigation', { name: 'Executive study sections' });
  const first = nav.getByRole('link', { name: /Decision/ });
  const market = nav.getByRole('link', { name: /Market/ });
  await expect.element(first).toHaveAttribute('aria-current', 'location');
  await market.click();
  await expect.element(market).toHaveAttribute('aria-current', 'location');
  expect(window.location.hash).toBe('#market');
  window.scrollTo({ top: 0, behavior: 'instant' });
  await expect.element(first).toHaveAttribute('aria-current', 'location');
});
