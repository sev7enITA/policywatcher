import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import Roadmap from '@/app/roadmap/page';
import { renderPage } from './render';

it('builds a governance workspace with the requested evidence depth and restores the candidate list', async () => {
  renderPage(await Roadmap({ searchParams: Promise.resolve({ lang: 'en' }) }));
  await page.getByText('Explore the adaptive workspace', { exact: true }).click();
  await page.getByRole('button', { name: /GRC \/ Legal/ }).click();
  await page.getByRole('button', { name: 'Operational', exact: true }).click();
  await expect.element(page.getByRole('link', { name: 'Open this profile in the dashboard' })).toHaveAttribute('href', '/?intent=grc&depth=operational');
  const filter = page.getByPlaceholder('Search title, evidence need or risk');
  await filter.fill('No candidate 712544');
  await expect.element(page.getByRole('heading', { name: 'No candidates match these filters' })).toBeVisible();
  await page.getByRole('button', { name: 'Reset candidate view' }).click();
  await expect.element(filter).toHaveValue('');
  await expect.element(page.getByRole('button', { name: 'Clear filters' })).toBeDisabled();
});
