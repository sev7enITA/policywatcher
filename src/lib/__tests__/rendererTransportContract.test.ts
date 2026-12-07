import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { acquireEngineTransport } from '../scraper';

const source = 'https://catalog.example/privacy';
const endpoint = 'https://renderer.example';
const send = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal('fetch', send.mockReset());
  vi.stubEnv('RENDERER_URL', endpoint);
  vi.stubEnv('RENDERER_SECRET', randomUUID());
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it('keeps renderer content, status and final address on an acknowledged read', async () => {
  const page = { html: '<article>Privacy notice</article>', status: 203, finalUrl: source + '?lang=en' };
  send.mockResolvedValueOnce(Response.json(page));
  expect(await acquireEngineTransport(source, 'rendered')).toMatchObject({ ok: true, ...page });
  expect(send).toHaveBeenCalledWith(endpoint + '/render', expect.objectContaining({ method: 'POST', body: JSON.stringify({ url: source }) }));
  send.mockResolvedValueOnce(Response.json({ html: page.html }));
  expect(await acquireEngineTransport(source, 'rendered')).toMatchObject({ ok: true, status: 200, finalUrl: source });
});
it.each([{ html: 10 }, { html: 'Notice', status: '200' }, { html: 'Notice', status: 670 },
  { html: 'Notice', finalUrl: 'incomplete' }, null])('rejects malformed renderer success receipts', async payload => {
  send.mockResolvedValueOnce(Response.json(payload));
  expect(await acquireEngineTransport(source, 'rendered')).toMatchObject({ ok: false, html: '', error: 'renderer_invalid_response' });
});
it('distinguishes upstream errors, missing content and an unconfigured renderer', async () => {
  send.mockResolvedValueOnce(Response.json({ error: 'temporarily_busy' }, { status: 503 }));
  expect(await acquireEngineTransport(source, 'rendered')).toMatchObject({ ok: false, status: 503, error: 'temporarily_busy' });
  send.mockResolvedValueOnce(new Response('Temporarily unavailable', { status: 503 }));
  expect(await acquireEngineTransport(source, 'rendered')).toMatchObject({ ok: false, error: 'renderer_503' });
  send.mockResolvedValueOnce(Response.json({ html: '', status: 0 }));
  expect(await acquireEngineTransport(source, 'rendered')).toMatchObject({ ok: false, status: 0, error: 'renderer_empty_html' });
  vi.stubEnv('RENDERER_SECRET', '');
  expect(await acquireEngineTransport(source, 'rendered')).toMatchObject({ ok: false, error: 'renderer_not_configured' });
  expect(send).toHaveBeenCalledTimes(3);
});
