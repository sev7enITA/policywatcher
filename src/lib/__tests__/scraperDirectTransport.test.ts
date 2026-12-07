import { EventEmitter } from 'node:events';
import type { IncomingHttpHeaders } from 'node:http';
import type { RequestOptions } from 'node:https';
import { Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { beforeEach, expect, it, vi } from 'vitest';
import { acquireEngineTransport, fetchDiscoveryDocument, scrapePolicyText } from '../scraper';

type Reply = { statusCode: number; body?: Buffer | string; headers?: IncomingHttpHeaders; interrupted?: boolean };
const { replies, calls } = vi.hoisted(() => ({ replies: [] as Reply[], calls: [] as RequestOptions[] }));
vi.mock('dns/promises', () => ({ lookup: async () => [{ address: '93.184.216.34', family: 4 }] }));
vi.mock('https', () => ({ default: { request: (options: RequestOptions, receive: (res: Readable) => void) => {
  calls.push(options);
  const reply = replies.shift();
  if (!reply) throw new Error('Unexpected request in the local fixture');
  return Object.assign(new EventEmitter(), { end() {
    const stream = Object.assign(Readable.from(reply.body ? [reply.body] : []), { statusCode: reply.statusCode, headers: reply.headers ?? {} });
    receive(stream);
    if (reply.interrupted) stream.emit('aborted');
  } });
} } }));
const url = 'https://catalog.example/privacy';
beforeEach(() => { replies.length = 0; calls.length = 0; });
it('follows a canonical path, decodes a compressed notice and limits validators to the first request', async () => {
  const html = '<article>Privacy notice</article>';
  replies.push({ statusCode: 301, headers: { location: '/legal/notice' } },
    { statusCode: 200, body: gzipSync(html), headers: { 'content-encoding': 'gzip', etag: '"published"' } });
  const result = await acquireEngineTransport(url, 'direct', { etag: '"previous"' });
  expect(result).toMatchObject({ ok: true, html, finalUrl: 'https://catalog.example/legal/notice', validators: { etag: '"published"' } });
  expect(calls[0]).toMatchObject({ hostname: '93.184.216.34', servername: 'catalog.example', headers: { host: 'catalog.example', 'If-None-Match': '"previous"' } });
  expect(calls[1].headers).not.toHaveProperty('If-None-Match');
});
it('preserves cache and retry receipts and rejects an interrupted body', async () => {
  const lastModified = 'Thu, 01 Jan 2026 10:00:00 GMT';
  replies.push({ statusCode: 304, headers: { 'last-modified': lastModified } }, { statusCode: 503, headers: { 'retry-after': '5' } },
    { statusCode: 200, body: 'Incomplete document', interrupted: true });
  expect(await acquireEngineTransport(url, 'direct', { lastModified })).toMatchObject({ status: 304, validators: { lastModified } });
  expect(calls[0].headers).toHaveProperty('If-Modified-Since', lastModified);
  expect(await acquireEngineTransport(url, 'direct')).toMatchObject({ ok: false, status: 503, retryAfterMs: 5000 });
  await expect(acquireEngineTransport(url, 'direct')).rejects.toThrow('response_interrupted');
});
it('retrieves a policy and a discovery document through the normal direct strategy', async () => {
  const html = '<html><body><main><h1>Privacy Policy</h1><p>' +
    'This privacy policy describes personal data, retention, access and deletion rights, processing purposes and consent. '.repeat(14) + '</p></main></body></html>';
  replies.push({ statusCode: 200, body: html }, { statusCode: 200, body: html });
  const policy = await scrapePolicyText(url);
  expect(policy).toMatchObject({ status: 'ok', source: 'direct' });
  expect(await fetchDiscoveryDocument(url)).toMatchObject({ status: 'ok', source: 'direct', content: html, httpStatus: 200 });
  expect(calls).toHaveLength(2);
});
