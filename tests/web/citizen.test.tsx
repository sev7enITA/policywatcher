import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import CitizenPage from '@/app/per-te/page';
import { CITIZEN_STORAGE_KEY } from '../../shared/citizen';
import { renderPage } from './render';
import { publicCitizenFeed } from './fixtures';

it.each([
  { lang: 'en', heading: /Your services.*Your choices/i, search: 'Find a service', follow: 'Follow', none: 'No service matches your search.' },
  { lang: 'it', heading: /I tuoi servizi.*Le tue scelte/i, search: 'Cerca un servizio', follow: 'Segui', none: 'Nessun servizio corrisponde alla ricerca.' },
])('finds and follows a service privately in $lang', async ({ lang, heading, search, follow, none }) => {
  const request = vi.spyOn(window, 'fetch').mockImplementation(async () => Response.json(publicCitizenFeed()));
  try {
    renderPage(await CitizenPage({ searchParams: Promise.resolve({ lang }) }));
    await expect.element(page.getByRole('heading', { name: heading })).toBeVisible();
    const searchBox = page.getByLabelText(search);
    await searchBox.fill('unlisted-service');
    await expect.element(page.getByText(none)).toBeVisible();
    await searchBox.fill('Paper Mill');
    await page.getByRole('button', { name: follow + ' Paper Mill', exact: true }).click();
    await expect.poll(() => JSON.parse(localStorage.getItem(CITIZEN_STORAGE_KEY) || '{}').followed).toMatchObject([
      { serviceId: 'service-0', name: 'Paper Mill' },
    ]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe('/api/v1/citizen-feed');
  } finally {
    request.mockRestore();
  }
});

it('records a reader choice against a published notice while preserving the original evidence', async () => {
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json(publicCitizenFeed()));
  try {
    renderPage(await CitizenPage({ searchParams: Promise.resolve({ lang: 'en' }) }));
    await page.getByRole('button', { name: 'Follow Paper Mill', exact: true }).click();
    await expect.element(page.getByText('Shorter retention period.', { exact: true })).toBeVisible();
    await page.getByText('Passages linked to this change', { exact: true }).click();
    await expect.element(page.getByText('Thirty days.', { exact: true })).toBeVisible();
    await expect.element(page.getByText('Ten days.', { exact: true })).toBeVisible();
    await page.getByText('Record your choice', { exact: true }).click();
    await page.getByRole('button', { name: 'I have read this', exact: true }).click();
    await expect.poll(() => JSON.parse(localStorage.getItem(CITIZEN_STORAGE_KEY) || '{}').choices).toMatchObject([
      { policyId: 'privacy', changeId: 'change-1', status: 'reviewed' },
    ]);
    const stored = localStorage.getItem(CITIZEN_STORAGE_KEY);
    expect(stored).not.toContain('Thirty days.');
    expect(request).toHaveBeenCalledTimes(1);
  } finally { request.mockRestore(); }
});
