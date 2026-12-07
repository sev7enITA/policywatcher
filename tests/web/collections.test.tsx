import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import CollectionsClient from '@/app/collections/CollectionsClient';
import { EVIDENCE_COLLECTION_STORAGE_KEY } from '@/components/AddToCollectionButton';
import { renderPage } from './render';

const id = '1c2a0000-1166-4000-8000-000000000001';
const record = {
  id, createdAt: '2026-10-12T09:00:00Z', overallRisk: 'Medium', overallScore: 5, summary: 'Service terms updated',
  sourceState: 'available', policy: { id: 'terms', name: 'Terms of service', type: 'Terms', jurisdiction: 'EU',
    dataStatus: 'available', company: { name: 'Atlas Publisher', slug: 'atlas', industry: 'Publishing' } },
};

it('builds a local review collection, keeps a cancelled reset and clears a confirmed reset', async () => {
  renderPage(<CollectionsClient records={[record]} initialSelectedIds={[]} hasSharedSelection={false}
    sharedSelectionError="" unavailableSharedCount={0} catalogUnavailable={false} />);
  await expect.element(page.getByRole('heading', { name: 'Evidence collections' })).toBeVisible();
  await expect.element(page.getByRole('link', { name: 'Evidence packet' })).toHaveAttribute('href', '/evidence/' + id);
  const search = page.getByPlaceholder('Company, policy, jurisdiction or summary');
  await search.fill('Other publisher');
  await expect.element(page.getByRole('checkbox', { name: 'Select' })).not.toBeInTheDocument();
  await search.fill('atlas');
  await page.getByRole('checkbox', { name: 'Select' }).click();
  await page.getByPlaceholder('Untitled local collection').fill('Editorial review');
  await page.getByRole('combobox').selectOptions('reviewed');
  const stored = () => JSON.parse(localStorage.getItem(EVIDENCE_COLLECTION_STORAGE_KEY) || '{}');
  await expect.poll(stored).toMatchObject({ title: 'Editorial review', selectedIds: [id], reviewStates: { [id]: 'reviewed' } });
  await page.getByRole('button', { name: 'Reset local collection' }).click();
  await page.getByRole('button', { name: 'Cancel reset' }).click();
  expect(stored().selectedIds).toEqual([id]);
  await page.getByRole('button', { name: 'Reset local collection' }).click();
  await page.getByRole('button', { name: 'Confirm local reset' }).click();
  await expect.element(page.getByText('No selected records')).toBeVisible();
  expect(stored().selectedIds || []).toEqual([]);
});
