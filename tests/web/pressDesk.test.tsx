import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import PressKit from '@/app/press-kit/page';
import { pressKitBoilerplates } from '@/lib/pressKit';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it.each([
  { lang: 'en' as const, label: 'Copy short boilerplate', failure: 'Copy failed.' },
  { lang: 'it' as const, label: 'Copia boilerplate breve', failure: 'Copia non riuscita.' },
])('copies the $lang press description and preserves manual access if clipboard permission is unavailable', async ({ lang, label, failure }) => {
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('Clipboard unavailable')).mockResolvedValue();
  const fallback = vi.spyOn(document, 'execCommand').mockReturnValue(false);
  renderPage(await PressKit({ searchParams: Promise.resolve({ lang }) }));
  const copy = page.getByRole('button', { name: label });
  await copy.click();
  await expect.element(page.getByRole('status')).toHaveTextContent(failure);
  expect(fallback).toHaveBeenCalledWith('copy');
  await copy.click();
  expect(write.mock.calls[1][0]).toBe(pressKitBoilerplates.short[lang]);
  await expect.element(page.getByRole('status')).toHaveTextContent(lang === 'en' ? 'Copied' : 'Copiato');
});
