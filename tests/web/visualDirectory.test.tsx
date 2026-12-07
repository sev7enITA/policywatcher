import { expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import Infographics from '@/app/infographics/page';
import Methodology from '@/app/methodology/confidence/page';
import { renderPage } from './render';

it('changes workspace lens and allows keyboard users to inspect a sitemap node', async () => {
  renderPage(<Infographics />);
  const lenses = page.getByRole('group', { name: 'Workspace intent' });
  await expect.element(lenses.getByRole('button', { name: 'GRC' })).toHaveAttribute('aria-pressed', 'true');
  await lenses.getByRole('button', { name: 'RESEARCH' }).click();
  await expect.element(lenses.getByRole('button', { name: 'RESEARCH' })).toHaveAttribute('aria-pressed', 'true');
  const node = page.getByRole('button', { name: 'Select Policy Timeline' });
  (node.element() as SVGElement).focus();
  await userEvent.keyboard('{Enter}');
  await expect.element(page.getByText('A chronological list of published changes derived from retrieved policy documents.')).toBeVisible();
  await expect.element(page.getByRole('link', { name: 'Open interactive Atlas' })).toHaveAttribute('href', '/atlas');
});

it('switches the evidence methodology language while keeping its source boundary accessible', async () => {
  renderPage(<Methodology />);
  await expect.element(page.getByRole('heading', { name: 'Evidence methodology' })).toBeVisible();
  await page.getByRole('button', { name: 'Italiano' }).click();
  await expect.element(page.getByRole('heading', { name: 'Metodologia delle evidenze' })).toBeVisible();
  await expect.element(page.getByRole('link', { name: /dashboard/i }).first()).toHaveAttribute('href', '/');
});
