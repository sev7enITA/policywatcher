import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import CrossCompanyMatrix from '@/components/CrossCompanyMatrix';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it('sorts a selected cohort by assessed KPI risk, restores its original order, and marks missing document types', async () => {
  // Keep the third-party logo request offline while exercising the actual table.
  const policy = document.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = "img-src 'self' data:";
  document.head.appendChild(policy);
  const rows = [
    ['r', 'Red Archive', 'Cloud/SaaS', 'Extensive', 'Moderate'], ['g', 'Green Studio', 'Consumer Goods', 'Minimal', ''],
    ['m', 'Amber Maps', 'Cloud/SaaS', 'Moderate', 'Minimal'], ['x', 'Excluded Org', 'Cloud/SaaS', 'Extensive', 'Extensive'],
  ].map(([id, name, industry, combined, privacy]) => ({ id, name, industry, website: 'https://local.example', kpis: { kpiDataCollection: combined },
    byType: privacy ? [{ type: 'privacy', kpis: { kpiDataCollection: privacy }, coverage: { assessedTypes: ['privacy'], requestedTypes: ['privacy'] } }] : [] }));
  const request = vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({ companies: rows }));
  renderPage(<CrossCompanyMatrix isOpen lang="en" companyIds={['r', 'g', 'm']} documentTypes={['privacy', 'terms']} onClose={() => {}} />);
  const table = page.getByRole('table');
  await expect.element(table.getByText('Red Archive')).toBeVisible();
  await expect.element(table.getByText('Excluded Org')).not.toBeInTheDocument();
  const order = () => table.getByRole('row').elements().flatMap(row => rows.filter(item => row.textContent?.includes(item.name)).map(item => item.id));
  const sort = table.getByTitle('Data Collection Scope');
  await sort.click();
  expect(order()).toEqual(['g', 'm', 'r']);
  await sort.click();
  expect(order()).toEqual(['r', 'm', 'g']);
  await sort.click();
  expect(order()).toEqual(['r', 'g', 'm']);
  await page.getByLabelText('KPI view by document type').selectOptions('privacy');
  const red = table.getByRole('row').filter({ hasText: 'Red Archive' });
  await expect.element(red).toHaveTextContent('Moderate');
  await expect.element(table.getByRole('row').filter({ hasText: 'Green Studio' })).toHaveTextContent('Not assessed');
  await page.getByRole('button', { name: 'Cloud/SaaS', exact: true }).click();
  expect(order()).toEqual(['r', 'm']);
  await page.getByRole('button', { name: /^Privacy \(/ }).click();
  await expect.element(sort).not.toBeInTheDocument();
  expect(request).toHaveBeenCalledTimes(1);
});
