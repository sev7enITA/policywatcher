import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { POST as chat } from '@/app/api/chat/route';
import { POST as press } from '@/app/api/press-metrics/route';
import { POST as scrape } from '@/app/api/scrape/route';
import { POST as confirm } from '@/app/api/subscribers/confirm/route';
import { POST as subscribe, DELETE as unsubscribe } from '@/app/api/subscribers/route';
import { POST as redeem } from '@/app/api/investor/redeem/route';
import { POST as speech } from '@/app/api/tts/route';

vi.mock('@/lib/auth', async original => ({ ...await original<typeof import('@/lib/auth')>(), isAuthorized: () => true }));
vi.mock('@/lib/investorAccess', async original => ({
  ...await original<typeof import('@/lib/investorAccess')>(), hasInvestorSessionSigningSecret: () => true,
}));
vi.mock('@/lib/rateLimit', async original => ({ ...await original<typeof import('@/lib/rateLimit')>(), rateLimit: () => null }));

function request(body: string, method = 'POST') {
  return new NextRequest('https://example.test/api/fixture', {
    method, headers: { 'Content-Type': 'application/json', origin: 'https://example.test' }, body,
  });
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
type Handler = (req: NextRequest) => Promise<Response>;
const cases: [string, Handler, string, string, number][] = [
  ['scrape ID type', scrape, 'POST', '{"policyId":1}', 400],
  ['scrape body size', scrape, 'POST', ' '.repeat(4097), 413],
  ['subscription structure', subscribe, 'POST', 'null', 400],
  ['mixed subscription scope', subscribe, 'POST', '{"email":"reader@example.test","regions":["EU","unlisted"]}', 400],
  ['subscription metadata', subscribe, 'POST', '{"email":"reader@example.test","industries":false}', 400],
  ['subscription name type', subscribe, 'POST', '{"email":"reader@example.test","name":[1]}', 400],
  ['unsubscribe address', unsubscribe, 'DELETE', '{"email":"invalid","token":"sample"}', 400],
  ['unsubscribe shape', unsubscribe, 'DELETE', '[]', 400],
  ['confirmation exact fields', confirm, 'POST', '{"extra":true}', 400],
  ['redemption body size', redeem, 'POST', ' '.repeat(4097), 413],
  ['press body without Content-Length', press, 'POST', ' '.repeat(257), 413],
  ['chat company identifier', chat, 'POST', '{"question":"Hello","companyIds":[" "]}', 400],
  ['speech request fields', speech, 'POST', '{"text":"Hello","voice":"unused"}', 400],
];
it.each(cases)('rejects invalid %s at the request boundary', async (_title, run, method, raw, expected) => {
  vi.stubEnv('POLICYWATCHER_ENGINE_V6', '');
  vi.stubEnv('POLICYWATCHER_SCANS_PAUSED', '');
  expect((await run(request(raw, method))).status).toBe(expected);
});

it.each([{}, { audioContent: 7 }, { audioContent: '!!!!' }, { audioContent: '' }])(
  'rejects a provider response without usable base64 audio', async payload => {
    vi.stubEnv('GOOGLE_TTS_API_KEY', randomUUID());
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(payload)));
    expect((await speech(request('{"text":"Example"}'))).status).toBe(502);
  },
);
it('returns decoded bytes from a successful audio response', async () => {
  vi.stubEnv('GOOGLE_TTS_API_KEY', randomUUID());
  const fixture = Uint8Array.from([0x49, 0x44, 0x33]);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ audioContent: Buffer.from(fixture).toString('base64') })));
  const response = await speech(request('{"text":"Example"}'));
  expect(response.status).toBe(200);
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(fixture);
});
