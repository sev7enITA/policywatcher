import { randomUUID } from 'node:crypto';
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
    ? { ok: true, active: 2 } : { ok: true, state: 'idle' }));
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
