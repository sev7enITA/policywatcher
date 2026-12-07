import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import CronPage from '@/app/admin/cron/page';
import ServicesPage from '@/app/admin/vps-services/page';
import TimelinePage from '@/app/timeline/page';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it('shows only read access to an auditor inspecting renderer and agent status', async () => {
  const request = vi.spyOn(window, 'fetch').mockImplementation(async () => Response.json({
    role: 'auditor', generatedAt: '2026-10-12T10:00:00Z',
    services: ['agent', 'renderer'].map(id => ({
      id, name: id, status: 'unconfigured', endpoint: null, configured: false, secretConfigured: false,
      latencyMs: null, httpStatus: null, health: null, error: null, checkedAt: '2026-10-12T10:00:00Z',
    })),
    appRuntime: { nodeEnv: 'test', rendererUrlConfigured: false, rendererSecretConfigured: false, agentUrlConfigured: false, agentSecretConfigured: false },
  }));
  renderPage(<ServicesPage />);
  await expect.element(page.getByRole('heading', { name: 'VPS Services' })).toBeVisible();
  await expect.element(page.getByText('Read-only verification of companion-service status, configuration evidence and timestamps.')).toBeVisible();
  await expect.element(page.getByRole('heading', { name: 'Renderer VPS' })).toBeVisible();
  await expect.element(page.getByRole('heading', { name: 'VPS Operations Agent' })).toBeVisible();
  await expect.element(page.getByRole('button', { name: 'Refresh ledger' })).not.toBeInTheDocument();
  expect(request.mock.calls.map(([url]) => url)).toEqual(['/api/admin/vps-services']);
});

it('shows that the cron manager has no scan history and does not start a scan when opened', async () => {
  const request = vi.spyOn(window, 'fetch').mockImplementation(async url => String(url).includes('/cron-status')
    ? Response.json({ isRunning: false, startedAt: null, lastCompletedAt: null, lastResult: null, lastError: null,
      progressTotal: 0, progressCurrent: 0, progressLog: [], progressActivity: '' })
    : Response.json({ companies: [] }));
  renderPage(<CronPage />);
  await expect.element(page.getByRole('heading', { name: 'Cron Manager' })).toBeVisible();
  await expect.element(page.getByText(/No scan results yet/)).toBeVisible();
  expect(new Set(request.mock.calls.map(([url]) => url))).toEqual(new Set(['/api/admin/cron-status', '/api/admin/companies']));
  expect(request.mock.calls.every(([, options]) => !options?.method || options.method === 'GET')).toBe(true);
});

it('recovers the public timeline from a failed response and sends the selected search to the archive', async () => {
  const empty = { changes: [], total: 0, page: 1, pageSize: 20, totalPages: 0 };
  const request = vi.spyOn(window, 'fetch')
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockImplementation(async () => Response.json(empty));
  renderPage(<TimelinePage />);
  await expect.element(page.getByRole('heading', { name: 'Archive unavailable' })).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect.element(page.getByRole('heading', { name: 'Archive unavailable' })).not.toBeInTheDocument();
  await page.getByPlaceholder('Search changes... (e.g. biometric, data retention, GDPR)').fill('retention');
  await expect.poll(() => request.mock.calls.some(([url]) => new URL(String(url), location.origin).searchParams.get('q') === 'retention')).toBe(true);
  await expect.element(page.getByRole('button', { name: /Clear all filters/i }).first()).toBeVisible();
});
