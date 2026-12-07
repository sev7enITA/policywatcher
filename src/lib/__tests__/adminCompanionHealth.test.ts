import { createHash, randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET, POST } from '../../app/api/admin/vps-services/route';
import { getSession } from '../adminAuth';
import { recordAdminAccess } from '../adminAccessLog';

vi.mock('../adminAuth', () => ({ getSession: vi.fn() }));
vi.mock('../adminAccessLog', () => ({ recordAdminAccess: vi.fn() }));
const path = 'https://catalog.example/api/admin/vps-services';
const transport = vi.fn<typeof fetch>();
function action(serviceId: string, operation: string) {
  return POST(new NextRequest(path, { method: 'POST', body: JSON.stringify({ serviceId, action: operation }) }));
}

beforeEach(() => {
  transport.mockReset();
  vi.stubGlobal('fetch', transport);
  vi.stubEnv('VPS_AGENT_URL', 'https://agent.example/private-route');
  vi.stubEnv('VPS_AGENT_SECRET', randomUUID());
  vi.stubEnv('RENDERER_URL', 'https://renderer.example/private-route');
  vi.stubEnv('RENDERER_SECRET', randomUUID());
  vi.mocked(getSession).mockReturnValue({ valid: true, role: 'admin' });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('withholds service commands from readers and signed-out sessions', async () => {
  vi.mocked(getSession).mockReturnValue({ valid: false });
  expect((await GET(new NextRequest(path))).status).toBe(401);
  vi.mocked(getSession).mockReturnValue({ valid: true, role: 'auditor' });
  expect((await action('agent', 'logs')).status).toBe(403);
  expect(transport).not.toHaveBeenCalled();
});

it('reports readiness from both companions and limits displayed addresses to their origin', async () => {
  transport.mockImplementation(async url => Response.json(String(url).endsWith('/readyz')
    ? { ok: true, active: 2 } : { ok: true, state: 'idle', agentVersion: '0.2.0' }));
  const status = await (await GET(new NextRequest(path))).json();
  expect(status.services).toMatchObject([
    { id: 'renderer', status: 'online', endpoint: 'https://renderer.example', health: { active: 2 } },
    { id: 'agent', status: 'online', endpoint: 'https://agent.example', health: { state: 'idle' } },
  ]);
  expect(JSON.stringify(status)).not.toContain('private-route');
});

it('keeps malformed configuration out of the diagnostics and avoids fetching it', async () => {
  vi.stubEnv('VPS_AGENT_URL', 'incomplete private setting');
  vi.stubEnv('RENDERER_URL', '');
  const status = await (await GET(new NextRequest(path))).json();
  expect(status.services).toMatchObject([{ status: 'misconfigured', endpoint: null }, { status: 'misconfigured', endpoint: null }]);
  expect(JSON.stringify(status)).not.toContain('incomplete private setting');
  expect(transport).not.toHaveBeenCalled();
});

it.each([() => new Response('temporarily unavailable'), () => Response.json({}), () => Response.json({ ok: false })])
('requires an affirmative agent receipt for operations even on HTTP 200', async reply => {
  transport.mockResolvedValue(reply());
  const result = await action('agent', 'backup');
  expect(result.status).toBe(502);
  expect(await result.json()).toMatchObject({ ok: false, error: 'invalid_agent_response' });
  expect(recordAdminAccess).toHaveBeenCalledWith(expect.objectContaining({ event: 'vps_operation' }));
});

it('reports operation locks and acknowledgements to the dashboard', async () => {
  transport.mockResolvedValueOnce(Response.json({ ok: false, error: 'operation_locked' }, { status: 423 }));
  expect((await action('agent', 'rollback')).status).toBe(423);
  transport.mockResolvedValueOnce(Response.json({ ok: true, lines: ['Service ready'] }));
  expect(await (await action('agent', 'logs')).json()).toMatchObject({ ok: true, result: { lines: ['Service ready'] } });
});

it('requires matching staging and update receipts in order before announcing acceptance', async () => {
  const content = Buffer.from('Offline receipt fixture');
  const version = '2.0.0';
  const filename = 'renderer-2.0.0.zip';
  const sha256 = createHash('sha256').update(content).digest('hex');
  const send = () => POST(new NextRequest(path, { method: 'POST', body: JSON.stringify({
    serviceId: 'agent', action: 'upload-and-update', version, filename, sha256, contentBase64: content.toString('base64'),
  }) }));
  const staged = { ok: true, staged: true, filename, version, sha256 };
  const accepted = { ok: true, accepted: true, version, operationId: randomUUID() };
  transport.mockResolvedValueOnce(Response.json({ ...staged, version: '1.0.0' }));
  expect(await (await send()).json()).toMatchObject({ ok: false, stage: 'upload' });
  expect(transport).toHaveBeenCalledTimes(1);
  transport.mockResolvedValueOnce(Response.json(staged)).mockResolvedValueOnce(Response.json({ ...accepted, accepted: false }));
  expect(await (await send()).json()).toMatchObject({ ok: false, stage: 'deployment' });
  transport.mockResolvedValueOnce(Response.json(staged)).mockResolvedValueOnce(Response.json(accepted));
  const result = await send();
  expect(result.status).toBe(202);
  expect(await result.json()).toMatchObject({ accepted: true, bytes: content.length, result: accepted });
});

it('rejects malformed or oversized readiness receipts before showing administrative health', async () => {
  for (const bad of [{ ok: true }, { ok: true, active: 'two' }, { ok: true, state: 'draining' },
    { ok: true, state: 'ready', notes: 'unverified' }, { ok: true, service: 'x'.repeat(20_000) }]) {
    transport.mockImplementation(async url => Response.json(String(url).endsWith('/readyz') ? bad
      : { ok: true, state: 'idle', agentVersion: '0.2.0' }));
    const payload = await (await GET(new NextRequest(path))).json();
    expect(payload.services[0]).toMatchObject({ status: 'degraded', health: null });
  }
});
it('accepts a complete readiness receipt and checks the rendered page status in smoke results', async () => {
  const ready = { ok: true, state: 'ready', active: 0, capacity: 4, uptimeSeconds: 100,
    service: 'policywatcher-renderer', version: '1.2.1', secretRotation: 'single-active',
    targetAllowlistCount: 1, subresourceAllowlistCount: 1, browserVersionMajor: '146', userAgentMode: 'browser-default' };
  transport.mockImplementation(async url => Response.json(String(url).endsWith('/readyz') ? ready
    : { ok: true, state: 'idle', agentVersion: '0.2.0' }));
  expect((await (await GET(new NextRequest(path))).json()).services[0]).toMatchObject({ status: 'online', health: ready });
  const reply = { html: '<p>Published privacy notice</p>'.repeat(10), finalUrl: 'https://catalog.example/', status: 200 };
  for (const code of [503, 200]) {
    transport.mockResolvedValueOnce(Response.json({ ...reply, status: code }));
    const response = await (await action('renderer', 'smoke-render')).json();
    expect(response.result).toMatchObject({ ok: code === 200, renderedStatus: code, finalUrl: reply.finalUrl });
    expect(response.result).not.toHaveProperty('html');
  }
});
