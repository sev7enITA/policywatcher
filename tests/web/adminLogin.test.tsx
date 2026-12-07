import { afterEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import AdminLoginPage from '@/app/admin/login/page';
import { renderPage } from './render';

function mountLogin() {
  const router = { bfcacheId: 'loginTest', back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };
  renderPage(<AppRouterContext.Provider value={router}><AdminLoginPage /></AppRouterContext.Provider>);
  return router;
}

afterEach(() => vi.restoreAllMocks());

it('validates missing credentials locally and navigates only after a successful role-bearing response', async () => {
  const requests = vi.spyOn(window, 'fetch')
    .mockResolvedValueOnce(Response.json({ success: false, error: 'Incorrect credentials.' }, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ success: true, role: 'auditor' }));
  const router = mountLogin();
  const submit = page.getByRole('button', { name: 'Sign In' });
  await submit.click();
  await expect.element(page.getByText('Please enter both username and password.')).toBeVisible();
  expect(requests).not.toHaveBeenCalled();
  await page.getByLabelText('Username').fill('local-reviewer');
  const password = crypto.randomUUID();
  await page.getByLabelText('Password').fill(password);
  await userEvent.keyboard('{Enter}');
  await expect.element(page.getByText('Incorrect credentials.')).toBeVisible();
  expect(router.push).not.toHaveBeenCalled();
  await submit.click();
  await expect.poll(() => router.push.mock.calls).toEqual([['/admin']]);
  expect(requests).toHaveBeenLastCalledWith('/api/admin/auth', expect.objectContaining({ method: 'POST', body: JSON.stringify({ username: 'local-reviewer', password }) }));
});

it('restores sign-in controls and differentiates a timed-out request from an unreachable service', async () => {
  vi.spyOn(window, 'fetch').mockRejectedValueOnce(new DOMException('Request timed out', 'AbortError')).mockRejectedValueOnce(new TypeError('Network unavailable'));
  const router = mountLogin();
  await page.getByLabelText('Username').fill('local-reviewer');
  await page.getByLabelText('Password').fill(crypto.randomUUID());
  const submit = page.getByRole('button', { name: 'Sign In' });
  await submit.click();
  await expect.element(page.getByText(/Login request timed out/)).toBeVisible();
  await submit.click();
  await expect.element(page.getByText(/Unable to reach the server/)).toBeVisible();
  await expect.element(submit).toBeEnabled();
  expect(router.push).not.toHaveBeenCalled();
});
