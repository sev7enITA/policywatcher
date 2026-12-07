import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import ConfirmSubscription from '@/app/confirm-subscription/page';
import Unsubscribe from '@/app/unsubscribe/page';
import { renderPage } from './render';

const query = vi.hoisted(() => ({ value: '' }));
vi.mock('next/navigation', async importOriginal => ({
  ...await importOriginal<typeof import('next/navigation')>(),
  useSearchParams: () => new URLSearchParams(query.value),
}));
afterEach(() => { query.value = ''; vi.restoreAllMocks(); });

it('removes subscription credentials from the address bar and retries confirmation after an unavailable response', async () => {
  const request = vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({}, { status: 503 })).mockResolvedValueOnce(Response.json({}));
  const credentials = { email: 'reader@example.test', token: crypto.randomUUID() };
  const initialUrl = location.href;
  try {
    renderPage(<ConfirmSubscription />);
    history.replaceState(null, '', '#' + new URLSearchParams(credentials));
    const confirm = page.getByRole('button', { name: 'Confirm subscription' });
    await expect.element(confirm).toBeEnabled();
    expect(location.hash).toBe('');
    expect(request).not.toHaveBeenCalled();
    await confirm.click();
    await expect.element(page.getByRole('alert')).toHaveTextContent('Confirmation is temporarily unavailable');
    await confirm.click();
    await expect.element(page.getByRole('status')).toHaveTextContent('Your confirmation has been processed.');
    const [url, options] = request.mock.calls[1];
    expect(url).toBe('/api/subscribers/confirm');
    expect(JSON.parse(String(options?.body))).toEqual(credentials);
  } finally { history.replaceState(null, '', initialUrl); }
});

it.each([false, true])('requires the email link before accepting an unsubscribe request (link supplied: %s)', async hasLink => {
  const address = 'reader@example.test';
  const params = new URLSearchParams({ email: address });
  if (hasLink) params.set('token', crypto.randomUUID());
  const request = vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({ error: 'Removal unavailable' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ message: 'Removed from the weekly digest.' }));
  query.value = params.toString();
  renderPage(<Unsubscribe />);
  await expect.element(page.getByLabelText('Email Address')).toHaveValue(address);
  const remove = page.getByRole('button', { name: 'Unsubscribe' });
  await remove.click();
  if (hasLink) {
    await expect.element(page.getByText('Removal unavailable')).toBeVisible();
    await remove.click();
    await expect.element(page.getByRole('heading', { name: 'You have unsubscribed' })).toBeVisible();
    await expect.element(page.getByText('Removed from the weekly digest.')).toBeVisible();
    const [url, options] = request.mock.calls[1];
    expect([url, options?.method]).toEqual(['/api/subscribers', 'DELETE']);
    expect(JSON.parse(String(options?.body))).toEqual(Object.fromEntries(params));
  } else {
    await expect.element(page.getByText(/A secure unsubscribe token is required/)).toBeVisible();
    expect(request).not.toHaveBeenCalled();
  }
});
