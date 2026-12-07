import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { InvestorAccessPanel } from '@/app/admin/InvestorAccessPanel';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it('revokes the selected grant even when another recipient has the same expiry', async () => {
  const grant = { id: 'm', recipientLabel: 'Magnolia Press', createdAt: '2026-10-12T10:00:00Z', expiresAt: '2026-10-19T10:00:00Z',
    status: 'active', lastAccessedAt: null, accessCount: 0 };
  const existing = { ...grant, id: 'r', recipientLabel: 'River Maps' };
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  const request = vi.spyOn(window, 'fetch').mockImplementation(async (input, options) => {
    if (options?.method === 'POST') return Response.json({ grant, magicPath: '/investor/local-example' });
    if (options?.method === 'DELETE') {
      const selected = String(input).endsWith('/r') ? existing : grant;
      return Response.json({ grant: { ...selected, status: 'revoked' } });
    }
    return Response.json({ grants: [existing] });
  });
  renderPage(<InvestorAccessPanel />);
  const create = page.getByRole('button', { name: 'Create 7-day link' });
  await expect.element(create).toBeDisabled();
  await page.getByPlaceholder(/Northstar Ventures/).fill(grant.recipientLabel);
  await create.click();
  const row = page.getByRole('row', { name: /River Maps/ });
  await row.getByRole('button', { name: 'Revoke' }).click();
  expect(request.mock.calls.filter(([, options]) => options?.method === 'DELETE')).toHaveLength(0);
  await row.getByRole('button', { name: 'Revoke' }).click();
  await expect.element(row.getByRole('cell', { name: 'Revoked' })).toBeVisible();
  expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining(existing.recipientLabel));
  await page.getByRole('button', { name: 'Copy secure link' }).click();
  expect(copy).toHaveBeenCalledWith(location.origin + '/investor/local-example');
  await page.getByRole('row', { name: /Magnolia Press/ }).getByRole('button', { name: 'Revoke' }).click();
  await expect.element(page.getByRole('complementary', { name: 'One-time secure link' })).not.toBeInTheDocument();
});
