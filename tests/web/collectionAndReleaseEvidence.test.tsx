import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import AddToCollectionButton, { EVIDENCE_COLLECTION_LIMIT, EVIDENCE_COLLECTION_STORAGE_KEY } from '@/components/AddToCollectionButton';
import { ReleaseImpactMap } from '@/components/ReleaseImpactMap';
import { RELEASE_IMPACT_DOMAINS, RELEASE_IMPACT_ITEMS } from '@/lib/releaseImpact';
import { renderPage } from './render';

it('prevents duplicates across two open controls and enforces a collection filled in another tab', async () => {
  const id = crypto.randomUUID();
  renderPage(<><AddToCollectionButton changeId={id} /><AddToCollectionButton changeId={id} lang="it" /></>);
  await page.getByRole('link', { name: 'Add this change to a local evidence collection' }).click();
  const italian = page.getByRole('link', { name: 'Evidenza già presente nella raccolta locale' });
  await italian.click();
  await expect.element(page.getByText('Questa evidenza è già nella raccolta locale.')).toBeVisible();
  const stored = JSON.parse(localStorage.getItem(EVIDENCE_COLLECTION_STORAGE_KEY)!);
  expect(stored).toMatchObject({ selectedIds: [id], reviewStates: { [id]: 'unreviewed' } });
  const full = { ...stored, selectedIds: Array.from({ length: EVIDENCE_COLLECTION_LIMIT }, () => crypto.randomUUID()), reviewStates: {} };
  localStorage.setItem(EVIDENCE_COLLECTION_STORAGE_KEY, JSON.stringify(full));
  window.dispatchEvent(new StorageEvent('storage', { key: EVIDENCE_COLLECTION_STORAGE_KEY }));
  const add = page.getByRole('link', { name: 'Add this change to a local evidence collection' });
  await add.click();
  await expect.element(page.getByText(`Collection limit reached: ${EVIDENCE_COLLECTION_LIMIT} public changes.`)).toBeVisible();
  expect(JSON.parse(localStorage.getItem(EVIDENCE_COLLECTION_STORAGE_KEY)!)).toEqual(full);
});

it('keeps the release impact inspector tied to the selected business or technical evidence and residual risk', async () => {
  renderPage(<ReleaseImpactMap />);
  const technical = new Set(RELEASE_IMPACT_DOMAINS.filter(domain => domain.kind === 'technical').map(domain => domain.id));
  const item = RELEASE_IMPACT_ITEMS.find(row => technical.has(row.domainId) && row.status === 'delivered')!;
  const domains = page.getByRole('group', { name: 'Domain' });
  const statuses = page.getByRole('group', { name: 'Status' });
  await domains.getByRole('button', { name: 'Technical' }).click();
  await statuses.getByRole('button', { name: 'Delivered' }).click();
  await page.getByText(item.title, { exact: true }).first().click();
  const inspector = page.getByRole('complementary', { name: 'Selected release impact' });
  await expect.element(inspector.getByRole('heading', { name: item.title })).toBeVisible();
  await expect.element(inspector).toHaveTextContent(item.evidence);
  await expect.element(inspector).toHaveTextContent(item.kri);
  await expect.element(inspector).toHaveTextContent(item.limitation);
  await domains.getByRole('button', { name: 'Business' }).click();
  await expect.element(inspector.getByRole('heading', { name: item.title })).not.toBeInTheDocument();
});
