import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import InvestorAccessClient from '@/app/investor/access/InvestorAccessClient';
import { renderPage } from './render';

const original = location.href;
afterEach(() => { history.replaceState(null, '', original); vi.restoreAllMocks(); });

it.each([
  ['revoked', 'This access has been withdrawn'], ['expired', 'This seven-day window has closed'],
  ['session-ended', 'This private session has ended'], ['unknown', 'This access link is incomplete'],
])('explains a %s outcome without attempting redemption when no fragment exists', async (outcome, heading) => {
  const url = new URL(location.href);
  url.searchParams.set('outcome', outcome);
  history.replaceState(null, '', url);
  const request = vi.spyOn(window, 'fetch');
  renderPage(<InvestorAccessClient />);
  await expect.element(page.getByRole('heading', { name: heading })).toBeVisible();
  expect(request).not.toHaveBeenCalled();
});

it.each([
  ['invalid', 'This access link is not valid'], ['unavailable', 'The data room is temporarily unavailable'],
])('removes the fragment before the local redemption request and handles a %s result', async (outcome, heading) => {
  const token = crypto.randomUUID();
  history.replaceState(null, '', '#token=' + token);
  const request = vi.spyOn(window, 'fetch').mockImplementation(async (url, opts) => {
    expect(location.hash).toBe('');
    expect(url).toBe('/api/investor/redeem');
    expect(opts).toMatchObject({ method: 'POST', credentials: 'include', body: JSON.stringify({ token }) });
    if (outcome === 'unavailable') throw new Error('Ledger offline');
    return Response.json({ outcome }, { status: 403 });
  });
  renderPage(<InvestorAccessClient />);
  await expect.element(page.getByRole('heading', { name: heading })).toBeVisible();
  expect(request).toHaveBeenCalledTimes(1);
  expect(document.body.textContent).not.toContain(token);
});
