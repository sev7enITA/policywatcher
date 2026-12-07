import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { InvestorAccessPanel } from '@/app/admin/InvestorAccessPanel';
import { renderPage } from './render';

const grant = { id: 'local-grant', recipientLabel: 'Example reviewer', createdAt: '2026-03-01T10:00:00Z', expiresAt: '2026-03-08T10:00:00Z', status: 'active', lastAccessedAt: null, accessCount: 0 };

afterEach(() => vi.restoreAllMocks());

it('retains the form on creation failure, displays the one-time link and removes it after confirmed revocation', async () => {
  const magicPath = '/study/fixture/' + crypto.randomUUID();
  const writes: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, options) => {
    if (!options?.method) return Response.json({ grants: [] });
    writes.push({ url, method: options.method, body: JSON.parse(String(options.body)) });
    if (options.method === 'POST') return writes.length === 1 ? Response.json({ error: 'Access ledger busy.' }, { status: 409 }) : Response.json({ grant, magicPath });
    return Response.json({ grant: { ...grant, status: 'revoked' } });
  });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  renderPage(<InvestorAccessPanel />);
  const label = page.getByLabelText('Investor or fund label');
  const create = page.getByRole('button', { name: 'Create 7-day link' });
  await expect.element(create).toBeDisabled();
  await label.fill(grant.recipientLabel);
  await create.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Access ledger busy.');
  await expect.element(label).toHaveValue(grant.recipientLabel);
  await create.click();
  await expect.element(label).toHaveValue('');
  const reveal = page.getByRole('complementary', { name: 'One-time secure link' });
  await expect.element(reveal).toHaveTextContent(new URL(magicPath, window.location.origin).href);
  const revoke = page.getByRole('button', { name: 'Revoke' });
  await revoke.click();
  expect(writes).toHaveLength(2);
  await revoke.click();
  await expect.element(page.getByRole('status')).toHaveTextContent('Access revoked for Example reviewer.');
  await expect.element(reveal).not.toBeInTheDocument();
  await expect.element(page.getByRole('row').filter({ hasText: grant.recipientLabel })).toHaveTextContent('Revoked');
  expect(confirm).toHaveBeenCalledTimes(2);
  const creation = { url: '/api/admin/investor-access', method: 'POST', body: { recipientLabel: grant.recipientLabel } };
  expect(writes).toEqual([creation, creation, { url: '/api/admin/investor-access/local-grant', method: 'DELETE', body: {} }]);
});

it('refreshes a temporarily unavailable ledger and preserves ongoing access when revocation fails', async () => {
  vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({ error: 'Ledger offline.' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ grants: [grant] }))
    .mockResolvedValueOnce(Response.json({ error: 'Ledger temporarily locked.' }, { status: 409 }));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  renderPage(<InvestorAccessPanel />);
  await expect.element(page.getByRole('alert')).toHaveTextContent('Ledger offline.');
  await page.getByRole('button', { name: 'Refresh' }).click();
  const revoke = page.getByRole('button', { name: 'Revoke' });
  await revoke.click();
  await expect.element(page.getByRole('status')).toHaveTextContent('Ledger temporarily locked.');
  await expect.element(revoke).toBeEnabled();
  await expect.element(page.getByRole('row').filter({ hasText: grant.recipientLabel })).toHaveTextContent('Active');
});
