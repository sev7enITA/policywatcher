import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import EmbedModal from '@/components/EmbedModal';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it('copies a publishable iframe that preserves the organisation name and the exact change', async () => {
  const companyName = 'Atlas "Maps" & Co.';
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  renderPage(<EmbedModal changeId="local-receipt" companyName={companyName} />);
  await page.getByRole('button', { name: 'Embed', exact: true }).click();
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect.element(page.getByRole('button', { name: 'Copied!' })).toBeVisible();
  const body = new DOMParser().parseFromString(copy.mock.calls[0][0], 'text/html').body;
  expect(body.firstElementChild?.getAttribute('title')).toBe(`PolicyWatcher - ${companyName} policy change`);
  expect(body.firstElementChild?.getAttribute('src')).toBe(`${location.origin}/embed/change/local-receipt`);
});

it('offers manual copying when both clipboard implementations reject the request', async () => {
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('Clipboard disabled'));
  const legacy = vi.spyOn(document, 'execCommand').mockReturnValue(false);
  renderPage(<EmbedModal changeId="local-receipt" companyName="Local Publisher" />);
  await page.getByRole('button', { name: 'Embed', exact: true }).click();
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  expect(legacy).toHaveBeenCalledWith('copy');
  await expect.element(page.getByRole('status')).toHaveTextContent('Select and copy the snippet manually.');
  await expect.element(page.getByRole('button', { name: 'Copy', exact: true })).toBeEnabled();
  expect(document.querySelector('textarea')).toBeNull();
  legacy.mockReturnValueOnce(true);
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect.element(page.getByRole('button', { name: 'Copied!' })).toBeVisible();
  await expect.element(page.getByRole('status')).not.toBeInTheDocument();
});
