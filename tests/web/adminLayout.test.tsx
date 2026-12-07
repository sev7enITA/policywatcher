import { afterEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import AdminLayout from '@/app/admin/layout';
import { renderPage } from './render';

function mountConsole(path = '/admin/database') {
  const router = { bfcacheId: 'layout-test', back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };
  renderPage(<AppRouterContext.Provider value={router}><PathnameContext.Provider value={path}>
    <AdminLayout><p>Protected fixture content.</p></AdminLayout>
  </PathnameContext.Provider></AppRouterContext.Provider>);
  return router;
}

afterEach(async () => { vi.restoreAllMocks(); await page.viewport(1280, 900); });

it('keeps verified auditor navigation available during metrics outages and returns keyboard focus when its guide closes', async () => {
  const source = vi.spyOn(window, 'fetch').mockImplementation(async (url, opts) => {
    if (url === '/api/admin/auth' && !opts?.method) return Response.json({ role: 'auditor' });
    return Response.json({}, { status: 503 });
  });
  const router = mountConsole();
  await expect.element(page.getByText('Protected fixture content.')).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Admin navigation' });
  await expect.element(nav.getByRole('link', { name: 'Database', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect.element(nav.getByRole('link', { name: 'Cron Manager' })).not.toBeInTheDocument();
  const trigger = page.getByRole('button', { name: 'Guide to this page' });
  await trigger.click();
  const guide = page.getByRole('dialog');
  await expect.element(guide.getByRole('heading', { name: 'Procedure' })).toBeVisible();
  await expect.element(guide.getByRole('button', { name: 'Close page guide' })).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  await expect.element(trigger).toHaveFocus();
  await page.getByRole('button', { name: 'Logout' }).click();
  await expect.poll(() => router.replace.mock.calls).toEqual([['/admin/login']]);
  expect(source).toHaveBeenLastCalledWith('/api/admin/auth', { method: 'DELETE' });
});

it('contains focus in the mobile navigation and restores it when the operator dismisses the drawer', async () => {
  await page.viewport(390, 844);
  vi.spyOn(window, 'fetch').mockImplementation(async url => url === '/api/admin/auth'
    ? Response.json({ role: 'admin' }) : Response.json({ data: { openPolicyInquiries: 2 } }));
  mountConsole();
  const trigger = page.getByRole('button', { name: 'Open admin navigation' });
  await trigger.click();
  const drawer = page.getByRole('dialog', { name: 'Admin navigation' });
  const close = drawer.getByRole('button', { name: 'Close admin navigation' });
  await expect.element(close).toHaveFocus();
  await expect.element(drawer.getByRole('link', { name: 'Cron Manager' })).toHaveAttribute('href', '/admin/cron');
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
  await expect.element(drawer.getByRole('button', { name: 'Logout' })).toHaveFocus();
  await userEvent.keyboard('{Tab}');
  await expect.element(close).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  await expect.element(drawer).not.toBeInTheDocument();
  await expect.element(trigger).toHaveFocus();
});

it('hides protected content on session verification errors and lets the operator return to login', async () => {
  vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({ error: 'Auth store not ready.' }, { status: 503 }));
  const router = mountConsole();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Auth store not ready.');
  await expect.element(page.getByText('Protected fixture content.')).not.toBeInTheDocument();
  await page.getByRole('button', { name: 'Back to login' }).click();
  expect(router.replace).toHaveBeenCalledExactlyOnceWith('/admin/login');
});

it('renders the login route directly without looking up an existing session', async () => {
  const source = vi.spyOn(window, 'fetch');
  mountConsole('/admin/login');
  await expect.element(page.getByText('Protected fixture content.')).toBeVisible();
  await expect.element(page.getByRole('navigation')).not.toBeInTheDocument();
  expect(source).not.toHaveBeenCalled();
});
