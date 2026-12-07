import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import MethodologyModal from '@/components/MethodologyModal';
import { renderPage } from './render';

it.each([
  { lang: 'en' as const, heading: 'Methodology & Transparency', kpi: 'Third-Party Sharing', source: 'Official text' },
  { lang: 'it' as const, heading: 'Metodologia e Trasparenza', kpi: 'Condivisione Terze Parti', source: 'Testo ufficiale' },
])('can audit the KPI definitions and dated public references in $lang', async ({ lang, heading, kpi, source }) => {
  const close = vi.fn();
  renderPage(<MethodologyModal isOpen lang={lang} onClose={close} />);
  await expect.element(page.getByRole('heading', { name: heading })).toBeVisible();
  await expect.element(page.getByText(kpi, { exact: true })).toBeVisible();
  const gdpr = page.getByRole('listitem').filter({ hasText: 'Regulation (EU) 2016/679' });
  await expect.element(gdpr).toHaveTextContent('2018-05-25');
  await expect.element(gdpr.getByRole('link', { name: source })).toHaveAttribute('href', 'https://eur-lex.europa.eu/eli/reg/2016/679/oj');
  await expect.element(page.getByRole('region').getByRole('listitem').filter({ hasText: /30 (hours|ore)/ })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  expect(close).toHaveBeenCalledOnce();
});
