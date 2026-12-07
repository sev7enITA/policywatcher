import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import VpsServicesPage from '@/app/admin/vps-services/page';
import { renderPage } from './render';

const date = '2026-03-01T10:00:00Z';
function services(role: string, lastOperation: Record<string, string> | null = null) {
  const common = { configured: true, secretConfigured: true, latencyMs: 42, httpStatus: 200, error: null, checkedAt: date };
  return {
    role, generatedAt: date, appRuntime: { nodeEnv: 'test', rendererUrlConfigured: true, rendererSecretConfigured: true, agentUrlConfigured: true, agentSecretConfigured: true },
    services: [
      { ...common, id: 'renderer', name: 'Renderer', endpoint: 'https://renderer.example', status: 'degraded', health: { ok: true, uptimeSeconds: 3720, version: '1.0.0' } },
      { ...common, id: 'agent', name: 'Agent', endpoint: 'https://agent.example', status: 'online', health: {
        agentVersion: '0.2.0', renderer: { current: { ok: true, version: '1.0.0' } }, lastOperation,
      } },
    ],
  };
}

afterEach(() => vi.restoreAllMocks());

it('recovers the renderer control panel after a failed initial service read', async () => {
  const calls = vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json(services('admin')));
  renderPage(<VpsServicesPage />);
  await expect.element(page.getByText('Unable to load VPS service status.')).toBeVisible();
  await page.getByRole('button', { name: 'Refresh status' }).click();
  await expect.element(page.getByRole('button', { name: 'Run render smoke test' })).toBeVisible();
  expect(calls.mock.calls.every(([url, opts]) => url === '/api/admin/vps-services' && !opts?.method)).toBe(true);
});

it('hashes a local ZIP and waits for a matching agent operation before reporting the outcome', async () => {
  const version = '1.3.0';
  const id = 'fixture-operation';
  const writes: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, options) => {
    expect(url).toBe('/api/admin/vps-services');
    if (options?.method === 'POST') {
      writes.push(JSON.parse(String(options.body)));
      return Response.json({ ok: true, result: { operationId: id } });
    }
    const last = writes.length ? { type: 'update', status: 'rolled_back', version, operationId: id } : null;
    return Response.json(services('admin', last));
  });
  renderPage(<VpsServicesPage />);
  const deploy = page.getByRole('button', { name: 'Upload, verify and deploy' });
  await expect.element(deploy).toBeDisabled();
  const fileInput = page.getByLabelText(/Choose Renderer package/);
  await fileInput.upload(new File([], 'empty.zip'));
  await expect.element(page.getByText(/Renderer packages must be between/)).toBeVisible();
  const bytes = Uint8Array.from([0x50, 0x4b, 5, 6, ...Array(18).fill(0)]);
  const filename = 'PolicyWatcher-renderer-1.3.0-vps.zip';
  await fileInput.upload(new File([bytes], filename, { type: 'application/zip' }));
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');
  await expect.element(page.getByLabelText('Browser-computed SHA-256')).toHaveValue(digest);
  await expect.element(page.getByLabelText('Target version')).toHaveValue(version);
  await page.getByLabelText('Target version').fill('bad version');
  await expect.element(deploy).toBeDisabled();
  await page.getByLabelText('Target version').fill(version);
  await deploy.click();
  await expect.element(page.getByText(/Package staged. Agent accepted/)).toBeVisible();
  await expect.element(page.getByText('Renderer 1.3.0 failed verification and the Agent restored the previous release.', { exact: true }).first(), { timeout: 8000 }).toBeVisible();
  expect(writes).toEqual([{ serviceId: 'agent', action: 'upload-and-update', version, filename, sha256: digest, contentBase64: btoa(String.fromCharCode(...bytes)) }]);
});

it('shows the bounded operation ledger only after the administrator requests it', async () => {
  const calls: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (_url, options) => {
    if (options?.method !== 'POST') return Response.json(services('admin'));
    calls.push(JSON.parse(String(options.body)));
    return Response.json({ ok: true, action: 'logs', result: { lines: ['Local job started.', 'Local job finished.'] } });
  });
  renderPage(<VpsServicesPage />);
  await expect.element(page.getByText(/No agent logs loaded/)).toBeVisible();
  await page.getByRole('button', { name: 'Refresh ledger' }).click();
  await expect.element(page.getByText(/Local job started/)).toHaveTextContent('Local job finished.');
  expect(calls).toEqual([{ serviceId: 'agent', action: 'logs' }]);
});
