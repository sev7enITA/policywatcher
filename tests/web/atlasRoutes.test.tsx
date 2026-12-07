import { expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import SiteAtlasClient from '@/app/atlas/SiteAtlasClient';
import { publicSectionNodes, publicSectionGroups } from '@/lib/publicSections';
import { renderPage } from './render';

it('filters the atlas by responsibility and follows a relationship from a keyboard-selected node', async () => {
  const node = publicSectionNodes.find(item => item.href === '/developers')!;
  const unrelated = publicSectionNodes.find(item => item.group !== node.group)!;
  renderPage(<SiteAtlasClient />);
  const filters = page.getByRole('region', { name: 'Atlas filters' });
  const graph = page.getByRole('group', { name: 'PolicyWatcher section relationship graph' });
  const select = graph.getByRole('button', { name: `Open ${node.label} details` });
  await filters.getByRole('button', { name: publicSectionGroups[node.group].label }).click();
  await expect.element(graph.getByRole('button', { name: `Open ${unrelated.label} details` })).not.toBeInTheDocument();
  (select.element() as SVGElement).focus();
  await userEvent.keyboard('{Enter}');
  const details = page.getByRole('complementary');
  await expect.element(details.getByRole('heading', { name: node.label })).toBeVisible();
  await expect.element(details.getByRole('link', { name: 'Open section' })).toHaveAttribute('href', node.href);
  await details.getByRole('listitem').getByRole('button').first().click();
  await expect.element(details.getByRole('heading', { name: node.label })).not.toBeInTheDocument();
  await filters.getByRole('button', { name: 'All sections' }).click();
  await expect.element(graph.getByRole('button', { name: `Open ${unrelated.label} details` })).toBeVisible();
});
