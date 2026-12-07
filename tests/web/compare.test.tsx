import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import CompareModal from '@/components/CompareModal';
import { renderPage } from './render';

const companies = ['Magnolia', 'River'].map(name => ({
  id: name.toLowerCase(), slug: name.toLowerCase(), name, logo: '', industry: 'Publishing',
  website: 'https://' + name.toLowerCase() + '.example', policies: [],
}));

function profile(index: number, complete: boolean) {
  const score = index ? 70 : 30;
  return { ...companies[index], overallRisk: index ? 'High' : 'Low', overallScore: index ? 7 : 3, policiesCount: 2,
    coverage: { assessedTypes: ['privacy'], requestedTypes: complete ? ['privacy'] : ['privacy', 'terms'], complete },
    byType: [{ type: 'privacy', policiesCount: 2, score: index ? 7 : 3 }],
    radar: [{ key: 'retention', labelEn: 'Retention period', labelIt: 'Conservazione', value: score, rawValue: index ? 'Long' : 'Short' }],
  };
}

afterEach(() => vi.restoreAllMocks());

it('shows document coverage, compares like-for-like assessments and restores the dialog after an invalid pairing', async () => {
  const close = vi.fn();
  const request = vi.spyOn(window, 'fetch').mockImplementation(async input => {
    const query = new URL(String(input), location.origin).searchParams;
    const complete = query.get('documents') === 'privacy';
    return Response.json({ companyA: profile(0, complete), companyB: profile(1, complete) });
  });
  renderPage(<CompareModal isOpen lang="en" companies={companies} documentTypes={['privacy', 'terms']} onClose={close} />);
  await expect.element(page.getByText(/Aggregate KPI comparison unavailable/)).toBeVisible();
  await page.getByLabelText('Document type to compare').selectOptions('privacy');
  const table = page.getByRole('table', { name: 'Comparison by document type' });
  await expect.element(table.getByRole('cell', { name: '3.0/10 · 2 docs' })).toBeVisible();
  await page.getByRole('button', { name: 'Retention period' }).click();
  await expect.element(page.getByRole('region', { name: 'Selected KPI detail' })).toHaveTextContent('Magnolia shows 40 points lower normalized concern.');
  expect(request.mock.calls.some(([url]) => new URL(String(url), location.origin).searchParams.get('documents') === 'privacy')).toBe(true);
  await page.getByLabelText('Select company B').selectOptions('magnolia');
  await expect.element(page.getByText('Pick two different companies')).toBeVisible();
  await page.getByLabelText('Select company B').selectOptions('river');
  await expect.element(table).toBeVisible();
  await page.getByRole('button', { name: 'Close comparison' }).click();
  await expect.poll(() => close.mock.calls.length).toBe(1);
});

it('explains an incomplete source response in the Italian comparison', async () => {
  vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({ companyA: profile(0, true) }));
  renderPage(<CompareModal isOpen lang="it" companies={companies} onClose={() => undefined} />);
  await expect.element(page.getByText('Il confronto pubblico è temporaneamente non disponibile.')).toBeVisible();
  await expect.element(page.getByRole('table')).not.toBeInTheDocument();
});
