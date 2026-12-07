import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import AccessLogsPage from '@/app/admin/access-logs/page';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it('exports only the matching audit entries and redirects when a later refresh loses authorization', async () => {
  const entry = { id: 'm', createdAt: '2026-10-12T10:00:00Z', event: 'login_success', username: 'operator-example', actorRole: 'admin',
    ipAddress: null, method: 'POST', path: '/admin/login', detail: 'via "test", local', userAgent: null };
  const hidden = { ...entry, id: 'r', username: 'another-recipient', detail: 'other' };
  const fetch = vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({ role: 'admin', count: 2, logs: [entry, hidden] }))
    .mockResolvedValueOnce(Response.json({}, { status: 403 }));
  const router = { bfcacheId: 'local', back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };
  const blobs: Blob[] = [];
  vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => { if (blob instanceof Blob) blobs.push(blob); return 'blob:local-ledger'; });
  const release = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  renderPage(<AppRouterContext.Provider value={router}><AccessLogsPage /></AppRouterContext.Provider>);
  await page.getByPlaceholder('Search access events...').fill('OPERATOR-EXAMPLE');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect(await blobs[0].text()).toBe('createdAt,event,username,actorRole,ipAddress,method,path,detail,userAgent\n"2026-10-12T10:00:00Z","login_success","operator-example","admin","","POST","/admin/login","via ""test"", local",""');
  expect(release).toHaveBeenCalledWith('blob:local-ledger');
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect.poll(() => router.push.mock.calls).toEqual([['/admin/login']]);
  expect(fetch.mock.calls.every(([url, opts]) => url === '/api/admin/access-logs?limit=200' && opts?.credentials === 'include')).toBe(true);
});
