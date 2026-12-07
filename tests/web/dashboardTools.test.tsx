import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import CrossCompanyMatrix from '@/components/CrossCompanyMatrix';
import LiveAssistant from '@/components/LiveAssistant';
import { renderPage } from './render';

const companies = ['Magnolia Press', 'Meadow Cloud'].map((name, i) => ({
  id: 'public-company-' + i, name, slug: 'public-company-' + i, industry: 'Publishing',
  logo: '', website: 'https://publisher.example', policies: [],
}));
afterEach(() => vi.restoreAllMocks());

it('retrieves a comparison matrix after a failed request and filters the matching company on device', async () => {
  const request = vi.spyOn(window, 'fetch')
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ companies: companies.map(company => ({
      ...company, kpis: { kpiDataCollection: 'Extensive' },
    })) }));
  renderPage(<CrossCompanyMatrix isOpen onClose={() => {}} lang="en" />);
  await expect.element(page.getByRole('heading', { name: 'KPI Governance Comparison Matrix' })).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  const search = page.getByPlaceholder('Search company...');
  await expect.element(page.getByRole('row').filter({ hasText: 'Meadow Cloud' }).first()).toBeVisible();
  await search.fill('Magnolia');
  await expect.element(page.getByRole('row').filter({ hasText: 'Meadow Cloud' })).not.toBeInTheDocument();
  await expect.element(page.getByRole('row').filter({ hasText: 'Magnolia Press' }).first()).toBeVisible();
  expect(request).toHaveBeenCalledTimes(2);
});

it.each([
  { lang: 'en' as const, mute: 'Mute voice responses', input: 'Ask a question about policies...' },
  { lang: 'it' as const, mute: 'Muta risposte vocali', input: 'Fai una domanda sulle policy...' },
])('submits a question for the selected companies without voice generation in $lang', async ({ lang, mute, input }) => {
  const answer = 'This source describes publication date and data retention.';
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({ answer, contextPoliciesCount: 1, availablePoliciesCount: 1 }));
  renderPage(<LiveAssistant companies={companies} documentTypes={['privacy']} lang={lang} onClose={() => {}} />);
  await page.getByRole('button', { name: mute }).click();
  const send = page.getByRole('button', { name: 'Send' });
  await expect.element(send).toBeDisabled();
  await page.getByPlaceholder(input).fill('Which public policies describe retention?');
  await send.click();
  await expect.element(page.getByText(answer, { exact: false })).toBeVisible();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).toBe('/api/chat');
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({
    question: 'Which public policies describe retention?', documentTypes: ['privacy'], companyIds: companies.map(company => company.id),
  });
});

it('sorts the selected company cohort on its privacy assessments and omits unrelated organizations', async () => {
  const full = { availableTypes: ['privacy', 'terms'], requestedTypes: ['privacy', 'terms'], assessedTypes: ['privacy', 'terms'] };
  const perType = { availableTypes: ['privacy'], requestedTypes: ['privacy'], assessedTypes: ['privacy'] };
  const companies = ['Magnolia', 'River', 'Unselected'].map((name, index) => ({
    id: 'm-' + index, name, slug: name.toLowerCase(), website: 'https://company.example', industry: 'Publishing', coverage: full,
    kpis: { kpiDataCollection: 'Moderate' }, byType: [{ type: 'privacy', coverage: perType, kpis: { kpiDataCollection: index ? 'Minimal' : 'Extensive' } }],
  }));
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({ companies }));
  renderPage(<CrossCompanyMatrix isOpen onClose={() => undefined} lang="en" documentTypes={['privacy', 'terms']} companyIds={['m-0', 'm-1']} />);
  const table = page.getByRole('table');
  await expect.element(table.getByText('Magnolia', { exact: false }).first()).toBeVisible();
  await expect.element(table.getByText('Unselected', { exact: false })).not.toBeInTheDocument();
  await page.getByLabelText('KPI view by document type').selectOptions('privacy');
  const first = table.getByRole('row').filter({ hasText: 'Magnolia' });
  await expect.element(first.getByText('Extensive', { exact: true })).toBeVisible();
  const header = table.getByRole('columnheader', { name: /Data Collection Scope/ });
  await header.click();
  const names = () => [...table.element().querySelectorAll('tbody tr')].map(row => row.textContent?.includes('Magnolia') ? 'Magnolia' : row.textContent?.includes('River') ? 'River' : '').filter(Boolean);
  await expect.poll(names).toEqual(['River', 'Magnolia']);
  await header.click();
  await expect.poll(names).toEqual(['Magnolia', 'River']);
  expect(request).toHaveBeenCalledOnce();
});
