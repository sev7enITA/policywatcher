import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import InvestorAccessClient from '@/app/investor/access/InvestorAccessClient';
import GlobalContextControl from '@/components/GlobalContextControl';
import { GLOBAL_CONTEXT_STORAGE_KEY } from '@/lib/globalContext';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it.each([
  { outcome: 'session-ended', title: 'This private session has ended' },
  { outcome: 'expired', title: 'This seven-day window has closed' },
])('explains an already $outcome access window without attempting redemption', async ({ outcome, title }) => {
  const request = vi.spyOn(window, 'fetch');
  renderPage(<InvestorAccessClient />);
  history.replaceState(null, '', '?outcome=' + outcome);
  await expect.element(page.getByRole('heading', { name: title })).toBeVisible();
  expect(request).not.toHaveBeenCalled();
});

it('removes an invitation fragment immediately and distinguishes a revoked invitation from an unavailable service', async () => {
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({ outcome: 'revoked' }, { status: 410 }));
  const invitation = crypto.randomUUID();
  renderPage(<InvestorAccessClient />);
  history.replaceState(null, '', '#token=' + invitation);
  await expect.element(page.getByRole('heading', { name: 'This access has been withdrawn' })).toBeVisible();
  expect(location.hash).toBe('');
  const [url, options] = request.mock.calls[0];
  expect([url, options?.method]).toEqual(['/api/investor/redeem', 'POST']);
  expect(JSON.parse(String(options?.body))).toEqual({ token: invitation });
});

it('keeps global context edits local until saved and clears an incompatible country after changing region', async () => {
  renderPage(<GlobalContextControl forcedLang="en" />);
  const trigger = page.getByTitle('Country and language');
  await trigger.click();
  const region = page.getByLabelText('Geographic region');
  const country = page.getByLabelText('Country / state');
  await region.selectOptions('europe');
  await country.selectOptions('it');
  await page.getByText('Italiano', { exact: true }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  expect(localStorage.getItem(GLOBAL_CONTEXT_STORAGE_KEY)).toBeNull();
  await trigger.click();
  await region.selectOptions('europe');
  await country.selectOptions('it');
  await page.getByRole('button', { name: 'Apply context' }).click();
  await expect.poll(() => JSON.parse(localStorage.getItem(GLOBAL_CONTEXT_STORAGE_KEY) || '{}')).toMatchObject({ region: 'europe', country: 'it' });
  await trigger.click();
  await region.selectOptions('north-america');
  await expect.element(country).toHaveValue('all');
});
