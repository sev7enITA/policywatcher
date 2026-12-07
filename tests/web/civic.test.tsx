import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import AssociationsClient from '@/app/associazioni/AssociationsClient';
import { ASSOCIATION_REVIEW_STORAGE_KEY, ASSOCIATION_VERTICAL_SCHEMA, summarizeAssociationRadar, type AssociationRadarItem } from '@/lib/associationVertical';
import { renderPage } from './render';

const item: AssociationRadarItem = {
  schema: ASSOCIATION_VERTICAL_SCHEMA, id: 'public-change-1', company: 'Magnolia Press', companySlug: 'magnolia',
  createdAt: '2026-10-12T10:00:00Z', industry: 'Publishing', policyName: 'Privacy policy', policyType: 'privacy',
  jurisdiction: 'EU', summary: 'Updated policy on newsletter data', sourceStage: 'fonte-verificata',
  attention: 'da-valutare', screeningScore: 4, themes: ['privacy-dati'], citizenQuestions: ['Who keeps the records?'],
  evidenceHref: '/evidence/public-change-1', changeHref: '/change/public-change-1', sourceBoundary: 'Published document',
};

it.each([
  { lang: 'en' as const, heading: 'Consumer associations', find: 'Company, policy or summary', empty: 'No results for these filters', reset: 'Reset filters' },
  { lang: 'it' as const, heading: 'Associazioni dei consumatori', find: 'Azienda, policy o sintesi', empty: 'Nessun risultato per questi filtri', reset: 'Reimposta i filtri' },
])('filters real civic evidence and searches the organization directory in $lang', async ({ lang, heading, find, empty, reset }) => {
  renderPage(<AssociationsClient lang={lang} items={[item]} summary={summarizeAssociationRadar([item])} catalogUnavailable={false} />);
  await expect.element(page.getByRole('heading', { name: heading })).toBeVisible();
  const search = page.getByPlaceholder(find);
  await search.fill('a different publisher');
  await expect.element(page.getByRole('heading', { name: empty })).toBeVisible();
  await page.getByRole('status').filter({ has: page.getByRole('heading', { name: empty }) }).getByRole('button', { name: reset }).click();
  await expect.element(search).toHaveValue('');
  await expect.element(page.getByText(item.summary, { exact: true })).toBeVisible();
  const directorySearch = page.getByTestId('civic-directory-search');
  await directorySearch.fill('unique absent organization');
  await expect.element(page.getByText(lang === 'en' ? 'No organization matches these filters.' : 'Nessuna organizzazione corrisponde a questi filtri.')).toBeVisible();
});

it('retains reviewed records and exports just the visible association dossier', async () => {
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  try {
    const other = { ...item, id: 'public-change-2', company: 'River Maps', companySlug: 'river-maps', summary: 'Map history update' };
    const catalog = [item, other];
    renderPage(<AssociationsClient lang="en" items={catalog} summary={summarizeAssociationRadar(catalog)} catalogUnavailable={false} />);
    const excluded = page.getByRole('checkbox', { name: other.company });
    await expect.element(excluded).toBeChecked();
    await excluded.click();
    await page.getByLabelText('Local review status').selectOptions('pronto-per-pubblicazione');
    await expect.element(page.getByText('Local reviewer status: it does not publish or approve anything automatically.')).toBeVisible();
    await expect.poll(() => JSON.parse(localStorage.getItem(ASSOCIATION_REVIEW_STORAGE_KEY) || '{}').states).toEqual({ [item.id]: 'pronto-per-pubblicazione' });
    const copy = page.getByRole('button', { name: 'Copy Markdown' });
    await copy.click();
    await expect.element(page.getByText('Markdown digest copied. Verify it before reuse or publication.')).toBeVisible();
    const [digest] = write.mock.calls[0];
    expect(digest).toContain(item.company);
    expect(digest).toContain(item.evidenceHref);
    expect(digest).not.toContain(other.company);
    write.mockRejectedValueOnce(new Error('Clipboard unavailable'));
    await copy.click();
    await expect.element(page.getByText('Copy is unavailable in this browser. You can use the Markdown download.')).toBeVisible();
    await page.getByRole('checkbox', { name: item.company }).click();
    await expect.element(copy).toBeDisabled();
  } finally { write.mockRestore(); }
});
