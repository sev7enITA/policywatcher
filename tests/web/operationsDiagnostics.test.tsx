import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import EnginePage from '@/app/admin/engine/page';
import WebhookDeliveryPage from '@/app/admin/webhook-delivery/page';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it('shows the stable-scanner boundary when preview is disabled and offers no preview run', async () => {
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({ enabled: false, schema: 'fixture', runs: [], reviews: [], policies: [] }));
  renderPage(<EnginePage />);
  await expect.element(page.getByRole('heading', { name: 'Preview is disabled' })).toBeVisible();
  await expect.element(page.getByText(/The current scanner remains active/)).toBeVisible();
  await expect.element(page.getByRole('heading', { name: 'Start a durable run' })).not.toBeInTheDocument();
  expect(request.mock.calls[0][0]).toBe('/api/admin/engine');
});

it('displays the worker failure and recent evidence review for a running isolated preview', async () => {
  const request = vi.spyOn(window, 'fetch').mockImplementation(async () => Response.json({
    enabled: true, hostedPreview: true, schema: 'fixture', publicationEnabled: false,
    implementationHash: 'published-test-fixture', worker: { active: false, error: 'Worker awaiting restart' },
    coverage: { total: 3, contracted: 2, verified: 1, awaitingConfirmation: 1 }, runs: [], policies: [],
    reviews: [{ id: 'public-review', status: 'pending', mode: 'preview', policyId: 'public-policy',
      createdAt: '2026-10-12T10:00:00Z', reasonsJson: '["Manual inspection required"]' }],
  }));
  renderPage(<EnginePage />);
  await expect.element(page.getByRole('heading', { name: /separate private environment/ })).toBeVisible();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Worker awaiting restart');
  await expect.element(page.getByRole('heading', { name: /Evidence reviews and observations.*1/ })).toBeVisible();
  expect(request.mock.calls.every(([, options]) => !options?.method || options.method === 'GET')).toBe(true);
});

it('filters delivered and failed webhook receipts in the auditor ledger without dispatching', async () => {
  const time = '2026-10-12T10:00:00Z';
  const recentDeliveries = ['failed', 'delivered'].map((status, i) => ({
    id: 'delivery-' + i, status, endpointId: 'demo', eventId: 'event-' + i, changeId: 'public-' + i, attemptCount: 1,
    lastAttemptAt: time, nextAttemptAt: null, deliveredAt: status === 'delivered' ? time : null, createdAt: time,
    lastStatusCode: status === 'delivered' ? 200 : 503, lastErrorCode: status === 'failed' ? 'http_error' : null,
  }));
  const request = vi.spyOn(window, 'fetch').mockImplementation(async () => Response.json({
    generatedAt: time, role: 'auditor', configured: true, configurationIssues: [],
    endpoints: [{ id: 'demo', origin: 'https://receiver.example', active: true, startAt: time, locale: 'en' }],
    metrics: { total: 2, pending: 0, processing: 0, retry: 0, delivered: 1, failed: 1 },
    recentDeliveries, boundary: 'Outbound delivery ledger',
  }));
  renderPage(<WebhookDeliveryPage />);
  const statuses = page.getByRole('group', { name: 'Filter deliveries by status' });
  await expect.element(page.getByText('event-0', { exact: true })).toBeVisible();
  await statuses.getByRole('button', { name: /Delivered/ }).click();
  await expect.element(page.getByText('event-1', { exact: true })).toBeVisible();
  await expect.element(page.getByText('event-0', { exact: true })).not.toBeInTheDocument();
  await page.getByRole('searchbox').fill('absent-receipt');
  await expect.element(page.getByText('No records match the current filters')).toBeVisible();
  expect(request.mock.calls.every(([, options]) => !options?.method || options.method === 'GET')).toBe(true);
});
