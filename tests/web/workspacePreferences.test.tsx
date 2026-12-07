import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import TermsPageClient from '@/app/terms/TermsPageClient';
import TermsGate from '@/components/TermsGate';
import GlobalContextControl from '@/components/GlobalContextControl';
import { GLOBAL_CONTEXT_STORAGE_KEY } from '@/lib/globalContext';
import { TERMS_STORAGE_KEY } from '@/lib/termsOfUse';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it('expires an old acknowledgement and opens the interactive workspace only after explicit acceptance', async () => {
  localStorage.setItem(TERMS_STORAGE_KEY, '1');
  const change = vi.fn();
  renderPage(<TermsGate lang="en" onLangToggle={() => {}} onAcceptanceChange={change}><h2>Local workspace</h2></TermsGate>);
  const review = page.getByRole('button', { name: 'Review use terms' });
  await review.click();
  expect(localStorage.getItem(TERMS_STORAGE_KEY)).toBeNull();
  const accept = page.getByRole('button', { name: 'Accept & Continue' });
  await expect.element(accept).toBeDisabled();
  await page.getByRole('button', { name: 'Back' }).click();
  await review.click();
  await page.getByRole('checkbox').click();
  await accept.click();
  await expect.element(page.getByRole('heading', { name: 'Local workspace' })).toBeVisible();
  expect(change.mock.calls).toEqual([[false], [true]]);
  expect(Number(localStorage.getItem(TERMS_STORAGE_KEY))).toBeGreaterThan(Date.now() - 15000);
});

it('keeps a current local acknowledgement valid between visits', async () => {
  localStorage.setItem(TERMS_STORAGE_KEY, String(Date.now()));
  const change = vi.fn();
  renderPage(<TermsGate lang="it" onLangToggle={() => {}} onAcceptanceChange={change}><h2>Archivio</h2></TermsGate>);
  await expect.element(page.getByRole('heading', { name: 'Archivio' })).toBeVisible();
  expect(change.mock.calls).toEqual([[true]]);
});

it('changes country and language only on save and reflects a preference cleared in another tab', async () => {
  renderPage(<GlobalContextControl forcedLang="en" />);
  const trigger = page.getByTitle('Country and language');
  await trigger.click();
  const dialog = page.getByRole('dialog');
  const region = dialog.getByLabelText('Geographic region');
  const country = dialog.getByLabelText('Country / state');
  await region.selectOptions('europe');
  await country.selectOptions('it');
  await region.selectOptions('north-america');
  await expect.element(country).toHaveValue('all');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(localStorage.getItem(GLOBAL_CONTEXT_STORAGE_KEY)).toBeNull();
  await trigger.click();
  await region.selectOptions('europe');
  await country.selectOptions('it');
  await dialog.getByText('Italiano', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Apply context' }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem(GLOBAL_CONTEXT_STORAGE_KEY)!)).toMatchObject({ region: 'europe', country: 'it', language: 'it' });
  expect(document.documentElement.dataset.policywatcherCountry).toBe('it');
  localStorage.removeItem(GLOBAL_CONTEXT_STORAGE_KEY);
  window.dispatchEvent(new StorageEvent('storage', { key: GLOBAL_CONTEXT_STORAGE_KEY, newValue: null }));
  await expect.poll(() => document.documentElement.dataset.policywatcherCountry).toBe('all');
});

it('renews only the dashboard acknowledgement from the public terms page', async () => {
  localStorage.setItem(TERMS_STORAGE_KEY, String(Date.now()));
  localStorage.setItem(GLOBAL_CONTEXT_STORAGE_KEY, 'independent fixture');
  renderPage(<TermsPageClient />);
  await page.getByRole('button', { name: 'Renew dashboard acknowledgement' }).click();
  await expect.element(page.getByRole('status')).toHaveTextContent('The saved acknowledgement was cleared.');
  expect(localStorage.getItem(TERMS_STORAGE_KEY)).toBeNull();
  expect(localStorage.getItem(GLOBAL_CONTEXT_STORAGE_KEY)).toBe('independent fixture');
});
