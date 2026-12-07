import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import CommandPalette from '@/components/CommandPalette';
import HowToModal from '@/components/HowToModal';
import { renderPage } from './render';

it('selects a matching company with the keyboard after recovering from an empty search', async () => {
  const close = vi.fn();
  const selectCompany = vi.fn();
  const unused = () => {};
  renderPage(<CommandPalette isOpen lang="en" companies={[
    { id: 'public-atlas', slug: 'atlas', name: 'Atlas Publisher', website: 'https://atlas.example', industry: 'Publishing', logo: '', policies: [] },
  ]} onClose={close} onSelectCompany={selectCompany} onSelectPolicy={unused} onClearFilters={unused}
  onSetIndustry={unused} onSetRisk={unused} onSetRegion={unused} onSetPerspective={unused} onOpenAssistant={unused}
  onOpenExport={unused} onOpenHowTo={unused} onToggleLanguage={unused} onOpenMatrix={unused}
  onOpenMethodology={unused} onOpenSubscribe={unused} onCopyView={unused} />);
  const field = page.getByRole('combobox');
  await field.fill('xyz-unlisted');
  await expect.element(page.getByText('No results. Try a company or policy name.')).toBeVisible();
  await field.fill('Atlas Publisher');
  await expect.element(page.getByRole('option', { name: /Atlas Publisher/ })).toBeVisible();
  await userEvent.keyboard('{Enter}');
  expect(selectCompany).toHaveBeenCalledWith('public-atlas');
  expect(close).toHaveBeenCalledOnce();
});

it('navigates the workspace tour and records a skipped session', async () => {
  const close = vi.fn();
  renderPage(<HowToModal lang="en" onClose={close} />);
  await expect.element(page.getByRole('heading', { name: 'Home screen tour' })).toBeVisible();
  await expect.element(page.getByRole('button', { name: 'Back', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect.element(page.getByRole('heading', { name: 'Interface density' })).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect.element(page.getByRole('heading', { name: 'Dashboard sections' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip tour' }).click();
  await expect.poll(() => close.mock.calls).toHaveLength(1);
  expect(sessionStorage.getItem('policywatcher_onboarding_session_seen')).toBe('true');
});

it.each([
  { label: 'Region: EU', action: 'region', value: 'EU' },
  { label: 'Risk: High', action: 'risk', value: 'High' },
  { label: 'Audience: Enterprise', action: 'audience', value: 'Enterprise' },
  { label: 'Clear all filters', action: 'reset', value: undefined },
])('applies the selected palette command "$label" to the active dashboard', async ({ label, action, value }) => {
  const close = vi.fn();
  const dispatch = vi.fn();
  const unused = () => undefined;
  renderPage(<CommandPalette isOpen lang="en" companies={[]} onClose={close}
    onSelectCompany={unused} onSelectPolicy={unused} onClearFilters={() => dispatch('reset', undefined)}
    onSetIndustry={unused} onSetRisk={risk => dispatch('risk', risk)} onSetRegion={region => dispatch('region', region)}
    onSetPerspective={audience => dispatch('audience', audience)} onOpenAssistant={unused} onOpenExport={unused}
    onOpenHowTo={unused} onToggleLanguage={unused} onOpenMatrix={unused} onOpenMethodology={unused} onOpenSubscribe={unused} onCopyView={unused} />);
  await page.getByRole('combobox').fill(label);
  await page.getByRole('option').filter({ hasText: label }).click();
  expect(dispatch).toHaveBeenCalledWith(action, value);
  expect(close).toHaveBeenCalledOnce();
});
