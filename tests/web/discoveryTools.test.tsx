import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import FeatureAtlas from '@/app/feature-atlas/page';
import ContractReview from '@/app/office-addin/contract-review/ContractReviewClient';
import { renderPage } from './render';

it.each([
  { lang: 'en', heading: 'Feature atlas', input: 'Search retrieval, correction, PDF…', empty: 'No capability matches this view.' },
  { lang: 'it', heading: 'Atlante delle funzioni', input: 'Cerca retrieval, correzioni, PDF…', empty: 'Nessuna funzione corrisponde ai filtri.' },
])('restores the feature catalog after an empty search in $lang', async ({ lang, heading, input, empty }) => {
  renderPage(await FeatureAtlas({ searchParams: Promise.resolve({ lang }) }));
  await expect.element(page.getByRole('heading', { name: heading })).toBeVisible();
  const search = page.getByPlaceholder(input);
  await search.fill('unlisted feature 94721');
  await expect.element(page.getByRole('heading', { name: empty })).toBeVisible();
  await search.fill('PDF');
  await expect.element(page.getByRole('heading', { name: empty })).not.toBeInTheDocument();
  await expect.element(search).toHaveValue('PDF');
});

it('derives a public evidence query from a Word selection and sends it only after consent', async () => {
  const clause = 'Our private draft specifies retention of personal data for 70 days.';
  const office = {
    CoercionType: { Text: 'text' }, AsyncResultStatus: { Succeeded: 'succeeded' },
    onReady: (ready: () => void) => ready(),
    context: { document: { getSelectedDataAsync: (_type: string, done: (value: { status: string; value: string }) => void) => done({ status: 'succeeded', value: clause }) } },
  };
  vi.stubGlobal('Office', office);
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({
    schemaVersion: '2026-08-26', release: '5.6.0', generatedAt: '2026-10-12T10:00:00.000Z', resultCount: 1, answerContext: 'Publication with a traceable source.',
    citations: 'https://magnolia.example/privacy', filterSummary: 'Privacy', boundary: 'Public evidence only',
  }));
  try {
    renderPage(<ContractReview />);
    const capture = page.getByRole('button', { name: 'Capture selection locally' });
    const lookup = page.getByRole('button', { name: 'Find public evidence' });
    await expect.element(lookup).toBeDisabled();
    await expect.poll(() => document.body.textContent?.includes('Waiting for a supported Word host')).toBe(false);
    await capture.click();
    await expect.element(lookup).toBeDisabled();
    expect(request).not.toHaveBeenCalled();
    await page.getByRole('checkbox').click();
    await lookup.click();
    await expect.element(page.getByText('1 public evidence record returned.')).toBeVisible();
    await expect.element(page.getByRole('link', { name: 'Source 1' })).toHaveAttribute('href', 'https://magnolia.example/privacy');
    const [url, options] = request.mock.calls[0];
    const query = new URL(String(url), location.origin);
    expect(query.pathname).toBe('/api/v1/agent/change-brief');
    expect(decodeURIComponent(query.search)).not.toContain('private draft');
    expect(options).toMatchObject({ method: 'GET', credentials: 'omit' });
    expect(options?.body).toBeUndefined();
  } finally { request.mockRestore(); Reflect.deleteProperty(window, 'Office'); }
});
