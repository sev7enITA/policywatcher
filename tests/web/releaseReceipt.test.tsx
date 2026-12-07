import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { ReleaseImpactMap } from '@/components/ReleaseImpactMap';
import ReleaseEvidencePulse from '@/components/ReleaseEvidencePulse';
import { getReleaseEvidencePulse } from '@/lib/releasePulse';
import { RELEASE_IMPACT_DOMAINS, RELEASE_IMPACT_ITEMS } from '@/lib/releaseImpact';
import { renderPage } from './render';

it('filters delivered technical work and identifies the validation and residual limitation of the selected item', async () => {
  renderPage(<ReleaseImpactMap />);
  await page.getByRole('button', { name: 'Technical', exact: true }).click();
  await page.getByRole('button', { name: 'Delivered', exact: true }).click();
  const technical = new Set(RELEASE_IMPACT_DOMAINS.filter(domain => domain.kind === 'technical').map(domain => domain.id));
  const delivered = RELEASE_IMPACT_ITEMS.filter(item => technical.has(item.domainId) && item.status === 'delivered');
  const selected = delivered[delivered.length - 1];
  await page.getByRole('button', { name: selected.title }).last().click();
  const inspector = page.getByRole('complementary', { name: 'Selected release impact' });
  await expect.element(inspector).toHaveTextContent(selected.evidence);
  await expect.element(inspector).toHaveTextContent(selected.limitation);
});

it('exposes the earlier release receipt and its exact evidence references from the Italian timeline', async () => {
  renderPage(<ReleaseEvidencePulse locale="it" />);
  const releases = getReleaseEvidencePulse();
  const previous = releases[Math.floor(releases.length / 2)];
  const selection = page.getByRole('button', { name: new RegExp('Apri ricevuta di release: ' + previous.displayVersion) }).first();
  await selection.click();
  await expect.element(selection).toHaveAttribute('aria-pressed', 'true');
  await expect.element(page.getByText(previous.boundary.it, { exact: true })).toBeVisible();
  const references = page.elementLocator(document.querySelector('[data-field="evidence"] dd')!);
  await expect.element(references).toHaveTextContent(previous.evidence.join(' · '));
});
