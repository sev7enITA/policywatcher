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

it('matches a notice on device and includes a chosen question only in the support draft', async () => {
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json(publicCitizenFeed()));
  const privateNote = 'Personal reference 72811';
  try {
    renderPage(await CitizenPage({ searchParams: Promise.resolve({ lang: 'en' }) }));
    const notice = page.getByLabelText('Notice text or link');
    const match = page.getByRole('button', { name: 'Look for local matches' });
    await match.click();
    await expect.element(page.getByText('Enter text or a link.')).toBeVisible();
    await notice.fill('An unrelated notice from an unknown company.');
    await match.click();
    await expect.element(page.getByText(/No match in the loaded catalog/)).toBeVisible();
    await notice.fill('Paper Mill newsletter at https://publisher.example/privacy. ' + privateNote);
    await match.click();
    await expect.element(page.getByRole('heading', { name: 'Possible services mentioned' })).toBeVisible();
    await expect.element(page.getByRole('link', { name: 'View public records' })).toHaveAttribute('href', '/knowledge/companies/paper-mill');
    await page.getByRole('button', { name: 'Follow Paper Mill', exact: true }).last().click();
    const question = 'Which published document sets the retention period?';
    await page.getByLabelText('Your question (optional)').fill(question);
    await page.getByText('Draft preview', { exact: true }).click();
    const draft = page.elementLocator(document.querySelector('pre')!);
    await expect.element(draft).toHaveTextContent(question);
    await expect.element(draft).toHaveTextContent('Paper Mill');
    await expect.element(draft).not.toHaveTextContent(privateNote);
    const saved = localStorage.getItem(CITIZEN_STORAGE_KEY);
    expect(saved).toContain('service-0');
    expect(saved).not.toContain(privateNote);
    expect(saved).not.toContain(question);
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect.element(notice).toHaveValue('');
    expect(request).toHaveBeenCalledTimes(1);
  } finally { request.mockRestore(); }
});

it('preserves unreadable preferences until the reader confirms deletion', async () => {
  localStorage.setItem(CITIZEN_STORAGE_KEY, 'unfinished local record');
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json(publicCitizenFeed()));
  try {
    renderPage(await CitizenPage({ searchParams: Promise.resolve({ lang: 'en' }) }));
    await expect.element(page.getByRole('button', { name: 'Export original file' })).toBeVisible();
    const reset = page.getByRole('button', { name: 'Delete data from this space' });
    await reset.click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    expect(localStorage.getItem(CITIZEN_STORAGE_KEY)).toBe('unfinished local record');
    await reset.click();
    await page.getByRole('button', { name: 'Confirm deletion' }).click();
    await expect.element(page.getByRole('button', { name: 'Export original file' })).not.toBeInTheDocument();
    expect(localStorage.getItem(CITIZEN_STORAGE_KEY)).not.toBe('unfinished local record');
  } finally { request.mockRestore(); }
});

it('appends earlier published changes, preserves the first window and clearly marks information after refresh fails', async () => {
  const first = publicCitizenFeed();
  first.history = { limit: 25, hasMore: true, nextCursor: 'earlier-window' };
  const earlier = { ...first, history: { limit: 25, hasMore: false, nextCursor: null }, changes: [
    { ...first.changes[0], id: 'older', publishedAt: '2026-09-10T09:00:00Z', detailPath: '/change/older', evidencePath: '/api/evidence-packet/older',
      summary: { en: 'Previous retention notice.', it: 'Avviso precedente.' } }, first.changes[0],
  ] };
  const request = vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json(first)).mockResolvedValueOnce(Response.json(earlier))
    .mockRejectedValueOnce(new Error('Local network offline'));
  try {
    renderPage(await CitizenPage({ searchParams: Promise.resolve({ lang: 'en' }) }));
    await page.getByRole('button', { name: 'Follow Paper Mill', exact: true }).click();
    await page.getByRole('button', { name: 'Load earlier changes' }).click();
    await expect.element(page.getByText('Previous retention notice.', { exact: true })).toBeVisible();
    await expect.element(page.getByText('Shorter retention period.', { exact: true })).toBeVisible();
    expect(new URL(String(request.mock.calls[1][0]), location.origin).searchParams.get('cursor')).toBe('earlier-window');
    await page.getByRole('button', { name: 'Refresh sources' }).click();
    await expect.element(page.getByText(/Sources are unreachable/)).toBeVisible();
    await expect.element(page.getByText('Previous retention notice.', { exact: true })).toBeVisible();
    expect(request).toHaveBeenCalledTimes(3);
  } finally { request.mockRestore(); }
});
