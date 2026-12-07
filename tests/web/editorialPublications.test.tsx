import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import NewsroomPageClient from '@/app/press-kit/NewsroomPageClient';
import PressKitClient from '@/app/press-kit/PressKitClient';
import { pressKitBoilerplates, pressKitReleases } from '@/lib/pressKit';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it('copies the English boilerplate and supports manual copy when neither clipboard path succeeds', async () => {
  const clipboard = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce(undefined);
  vi.spyOn(document, 'execCommand').mockReturnValue(false);
  renderPage(<PressKitClient lang="en" />);
  const copy = page.getByRole('button', { name: 'Copy short boilerplate' });
  await copy.click();
  await expect.element(page.getByText('Copy failed. Select the text and copy it manually.')).toBeVisible();
  await copy.click();
  await expect.element(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  expect(clipboard).toHaveBeenLastCalledWith(pressKitBoilerplates.short.en);
});

it('keeps data-room usage anonymous and does not double-count the read when switching language', async () => {
  const fetch = vi.spyOn(window, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
  renderPage(<NewsroomPageClient view="data" />);
  await expect.element(page.getByRole('heading', { name: 'Dated snapshots and available formats.' })).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'Italiano' }).click();
  await expect.element(page.getByRole('heading', { name: 'Snapshot datati e formati disponibili.' })).toBeVisible();
  expect(fetch.mock.calls.filter(([url]) => url === '/api/press-metrics')).toEqual([['/api/press-metrics', expect.objectContaining({ method: 'POST', credentials: 'omit', body: JSON.stringify({ eventType: 'data_room_view', target: 'data-room', locale: 'en' }) })]]);
});

it('keeps a release record’s dates, evidence and language switch bound to the selected release', async () => {
  const release = pressKitReleases[0];
  renderPage(<NewsroomPageClient view="release-detail" releaseSlug={release.slug} initialLang="it" />);
  await expect.element(page.getByRole('heading', { name: release.title.it })).toBeVisible();
  await expect.element(page.getByRole('main')).toHaveTextContent(release.datePublished);
  await expect.element(page.getByRole('main')).toHaveTextContent(release.boundaries[0].it);
  await expect.element(page.getByRole('main').getByRole('link', { name: 'English' })).toHaveAttribute('href', '/press-kit/releases/' + release.slug);
});
