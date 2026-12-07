import { gzipSync } from 'node:zlib';
import { collectionEndpoint, readArchiveRecord } from '../commonCrawlIndex';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  scrapePolicyText,
  type ScraperControlledFallbacks,
  type TransportResult,
} from '../scraper';

const URL = 'https://8.8.8.8/policy';
const POLICY_HTML = `
  <html><body><main>
    <h1>Privacy Policy</h1>
    <p>${'We collect personal data and information for account services. Users have privacy rights, cookie consent controls, retention details, processing purposes, third party disclosure terms, legal agreement protections, and GDPR remedies. '.repeat(8)}</p>
  </main></body></html>
`;

function failed(error: string, status = 403): TransportResult {
  return { ok: false, html: '', status, finalUrl: URL, error };
}

function accepted(finalUrl = URL, archiveTimestamp?: string): TransportResult {
  return {
    ok: true,
    html: POLICY_HTML,
    status: 200,
    finalUrl,
    error: '',
    archiveTimestamp,
  };
}

function controlled(
  overrides: Partial<ScraperControlledFallbacks>
): ScraperControlledFallbacks {
  return {
    skipDelays: true,
    direct: async () => failed('HTTP 403'),
    http2: async () => failed('h2_status_403'),
    wayback: async () => failed('wayback_no_snapshots', 0),
    commoncrawl: async () => failed('cc_no_results', 0),
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('controlled fallback rescue smoke tests', () => {
  it('accepts evidence rescued by the HTTP/2 strategy', async () => {
    const result = await scrapePolicyText(URL, {
      controlledFallbacks: controlled({ http2: async () => accepted() }),
    });

    expect(result.status).toBe('ok');
    expect(result.source).toBe('http2');
    expect(result.diagnostics?.map((item) => `${item.source}:${item.status}`))
      .toEqual(['direct:failed', 'http2:ok']);
  });

  it('accepts evidence rescued by the renderer strategy', async () => {
    const result = await scrapePolicyText(URL, {
      controlledFallbacks: controlled({ rendered: async () => accepted() }),
    });

    expect(result.status).toBe('ok');
    expect(result.source).toBe('rendered');
    expect(result.diagnostics?.at(-1)).toMatchObject({ source: 'rendered', status: 'ok' });
  });

  it('accepts fresh evidence rescued by Common Crawl', async () => {
    vi.stubEnv('RENDERER_URL', '');
    vi.stubEnv('RENDERER_SECRET', '');
    const result = await scrapePolicyText(URL, {
      archiveNotBefore: new Date('2026-08-01T00:00:00Z'),
      controlledFallbacks: controlled({
        commoncrawl: async () => accepted(
          'commoncrawl://8.8.8.8/policy',
          '20260805090000'
        ),
      }),
    });

    expect(result.status).toBe('ok');
    expect(result.source).toBe('commoncrawl');
    expect(result.archiveTimestamp).toBe('2026-08-05T09:00:00.000Z');
    expect(result.diagnostics?.at(-1)).toMatchObject({ source: 'commoncrawl', status: 'ok' });
  });

  it('keeps untrusted transport details out of console logs while retaining diagnostics', async () => {
    vi.stubEnv('RENDERER_URL', '');
    vi.stubEnv('RENDERER_SECRET', '');
    const forgedError = 'timeout\r\n[Admin] forged';
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const result = await scrapePolicyText(URL, {
      controlledFallbacks: controlled({ direct: async () => failed(forgedError, 0) }),
    });

    const consoleOutput = log.mock.calls.map(([message]) => String(message)).join('\n');
    expect(result.diagnostics?.find((item) => item.source === 'direct')?.reason).toBe(forgedError);
    expect(consoleOutput).toContain('[Scraper] [1/5] Transport failure recorded.');
    expect(consoleOutput).toContain('[Scraper] [ERROR] All 5 strategies exhausted.');
    expect(consoleOutput).not.toContain('[Admin] forged');
  });
});

describe('public archive index and document record contracts', () => {
  const id = 'CC-MAIN-2026-47';
  const index = 'https://index.commoncrawl.org/' + id + '-index';
  const filename = 'crawl-data/' + id + '/segments/fixture/warc/part.warc.gz';
  const record = { url: URL, filename, length: '25', offset: '10', timestamp: '20261201000000' };

  it('accepts canonical collection endpoints, numeric ranges and ordinary public captures', () => {
    expect(collectionEndpoint({ id, 'cdx-api': index })).toBe(index);
    expect(collectionEndpoint({ id, 'cdx-api': 'https://index.example/catalog' })).toBeNull();
    expect(collectionEndpoint(null)).toBeNull();
    expect(collectionEndpoint({ id: 2, 'cdx-api': index })).toBeNull();
    expect(readArchiveRecord(record, 50)).toMatchObject({ offset: 10, length: 25, filename });
    for (const fields of [{ filename: '/record.warc.gz' }, { url: 'missing' }, { offset: -1 }, { length: '25 bytes' },
      { length: 51 }, { offset: Number.MAX_SAFE_INTEGER }, { timestamp: 'unknown' }]) {
      expect(readArchiveRecord({ ...record, ...fields }, 50)).toBeNull();
    }
  });

  it('performs the complete archive fallback against bounded index, CDX and WARC fixtures', async () => {
    const bytes = gzipSync(Buffer.from('WARC/1.0\r\n\r\n' + POLICY_HTML.trimStart()));
    const fixtureFetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (target, options) => {
      const url = String(target);
      if (url === 'https://index.commoncrawl.org/collinfo.json') return Response.json([{ id, 'cdx-api': index }]);
      if (url.startsWith(index + '?')) return Response.json({ ...record, length: String(bytes.length) });
      expect(url).toBe('https://data.commoncrawl.org/' + filename);
      expect(new Headers(options?.headers).get('range')).toBe('bytes=10-' + (9 + bytes.length));
      return new Response(new Uint8Array(bytes), { status: 206 });
    });
    try {
      const result = await scrapePolicyText(URL, { controlledFallbacks: controlled({ commoncrawl: undefined }) });
      expect(result).toMatchObject({ source: 'commoncrawl', status: 'ok', archiveTimestamp: '2026-12-01T00:00:00.000Z' });
      expect(fixtureFetch).toHaveBeenCalledTimes(3);
    } finally { fixtureFetch.mockRestore(); }
  });
});

describe('Wayback capture selection from the two public index formats', () => {
  it.each(['availability', 'cdx'] as const)('retrieves a validated timestamp for the requested policy via %s', async index => {
    const timestamp = '20261123102345';
    const calls: string[] = [];
    const read = vi.spyOn(globalThis, 'fetch').mockImplementation(async target => {
      const url = String(target);
      calls.push(url);
      if (url.startsWith('https://archive.org/wayback/available?')) return Response.json({ archived_snapshots: {
        closest: { available: true, timestamp: index === 'availability' ? timestamp : '20260230000000' },
      } });
      if (url.startsWith('https://web.archive.org/cdx/search/')) return Response.json([['timestamp'], [timestamp], [false]]);
      expect(url).toBe('https://web.archive.org/web/' + timestamp + 'id_/' + URL);
      return new Response(POLICY_HTML);
    });
    try {
      const result = await scrapePolicyText(URL, { controlledFallbacks: controlled({ wayback: undefined }) });
      expect(result).toMatchObject({ status: 'ok', source: 'wayback', archiveTimestamp: '2026-11-23T10:23:45.000Z' });
      expect(calls).toHaveLength(index === 'availability' ? 2 : 3);
    } finally { read.mockRestore(); }
  });
});
