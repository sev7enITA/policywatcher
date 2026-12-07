import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import WebhookDeliveryPage from '@/app/admin/webhook-delivery/page';
import { renderPage } from './render';

const date = '2026-03-01T10:00:00Z';
function ledger(status: string) {
  return Response.json({
    generatedAt: date, role: 'admin', configured: true, configurationIssues: [],
    endpoints: [{ id: 'local', origin: 'https://receiver.example', active: true, startAt: date, locale: 'en' }],
    metrics: { total: 1, pending: 0, processing: 0, retry: Number(status === 'retry'), delivered: Number(status === 'delivered'), failed: Number(status === 'failed') },
    recentDeliveries: [{ id: 'receipt', endpointId: 'local', eventId: 'fixture-event', changeId: 'change', status, attemptCount: 2,
      nextAttemptAt: status === 'retry' ? date : null, lastAttemptAt: date, lastStatusCode: status === 'delivered' ? 200 : 503,
      lastErrorCode: status === 'delivered' ? null : 'http_error', deliveredAt: status === 'delivered' ? date : null, createdAt: date }],
    boundary: 'Fixture receipts from the local queue.',
  });
}
afterEach(() => vi.restoreAllMocks());

it('retries a terminal receipt after a rejected request, then reconciles the refreshed ledger after a bounded cycle', async () => {
  const calls: unknown[] = [];
  let status = 'failed';
  vi.spyOn(window, 'fetch').mockImplementation(async (url, opts) => {
    expect(url).toBe('/api/admin/webhook-delivery');
    if (!opts?.method || opts.method === 'GET') return ledger(status);
    calls.push({ method: opts.method, body: JSON.parse(String(opts.body)) });
    if (calls.length === 1) return Response.json({ error: 'Receipt is locked.' }, { status: 409 });
    status = opts.method === 'PATCH' ? 'retry' : 'delivered';
    return Response.json({ message: opts.method === 'PATCH' ? 'Retry accepted.' : 'Cycle completed.' });
  });
  renderPage(<WebhookDeliveryPage />);
  const retry = page.getByRole('button', { name: 'Retry delivery receipt' });
  await retry.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Receipt is locked.');
  await retry.click();
  await expect.element(retry).not.toBeInTheDocument();
  const row = page.getByRole('row').filter({ hasText: 'fixture-event' });
  await expect.element(row).toHaveTextContent(/retry/i);
  await page.getByRole('button', { name: 'Run bounded cycle' }).click();
  await expect.element(row).toHaveTextContent(/delivered/i);
  expect(calls).toEqual([{ method: 'PATCH', body: { deliveryId: 'receipt', action: 'retry' } }, { method: 'PATCH', body: { deliveryId: 'receipt', action: 'retry' } }, { method: 'POST', body: {} }]);
});

it('guides a read-only auditor from a failed load to configuration, scheduled retries and the settled ledger', async () => {
  const initial = await ledger('retry').json();
  const scheduled = { ...initial, role: 'auditor' };
  const configuration = { ...scheduled, configured: false, endpoints: [], configurationIssues: [{ code: 'missing_receiver', detail: 'Configure the deployment destination.' }] };
  const processing = { ...scheduled, metrics: { ...initial.metrics, processing: 1, retry: 0 }, recentDeliveries: [{ ...initial.recentDeliveries[0], status: 'processing' }] };
  const finished = { ...await ledger('delivered').json(), role: 'auditor' };
  const fetch = vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({ error: 'Local queue unavailable.' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json(configuration)).mockResolvedValueOnce(Response.json(scheduled))
    .mockResolvedValueOnce(Response.json(processing)).mockResolvedValueOnce(Response.json(finished));
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
  renderPage(<WebhookDeliveryPage />);
  await expect.element(page.getByRole('alert')).toHaveTextContent('Local queue unavailable.');
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('button', { name: 'Review configuration' }).click();
  expect(scroll.mock.instances).toContain(document.getElementById('configuration-heading'));
  await expect.element(page.getByText('Configure the deployment destination.')).toBeVisible();
  await expect.element(page.getByRole('button', { name: 'Run bounded cycle' })).not.toBeInTheDocument();
  const refresh = page.getByRole('button', { name: 'Refresh', exact: true });
  await refresh.click();
  await page.getByRole('searchbox').fill('absent');
  await expect.element(page.getByText('No records match the current filters')).toBeVisible();
  await page.getByRole('button', { name: 'View scheduled work' }).click();
  await expect.element(page.getByRole('searchbox')).toHaveValue('');
  await expect.element(page.getByRole('row').filter({ hasText: 'fixture-event' })).toHaveTextContent(/retry/i);
  await page.getByRole('searchbox').fill('absent');
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect.element(page.getByRole('searchbox')).toHaveValue('');
  await refresh.click();
  await page.getByRole('button', { name: 'Refresh state' }).click();
  await expect.element(page.getByRole('row').filter({ hasText: 'fixture-event' })).toHaveTextContent(/delivered/i);
  expect(fetch.mock.calls.map(([, opts]) => opts?.method || 'GET')).toEqual(Array(5).fill('GET'));
});
