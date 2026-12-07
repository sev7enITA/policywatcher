import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import EditorialImageCard from '@/components/pulse/EditorialImageCard';
import { GET as changeCard } from '@/app/api/og/change/[id]/route';
import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';
import { GET as trends } from '@/app/api/trends/route';
import { GET as companies } from '@/app/api/companies/route';
import { GET as compare } from '@/app/api/compare/route';
import { GET as matrix } from '@/app/api/matrix/route';
import { GET as changes } from '@/app/api/changes/route';
import { GET as evidence } from '@/app/api/evidence-status/route';
import { GET as continuity } from '@/app/api/source-continuity/route';
import { GET as suspended } from '@/app/api/source-suspensions/route';
import { GET as policy } from '@/app/api/policies/[id]/route';
import { GET as press } from '@/app/api/press/coverage/route';
import { GET as observatory } from '@/app/api/v1/observatory/route';
import { GET as readiness } from '@/app/api/v1/publication-readiness/route';
import { GET as conformance } from '@/app/api/v1/webhook-conformance-suite/route';
import { GET as verification } from '@/app/api/v1/webhook-verification-kit/route';
import { GET as brief } from '@/app/api/v1/agent/change-brief/route';
import { GET as report } from '@/app/api/report/[policyId]/route';
import { GET as pack } from '@/app/api/pulse/story-pack/[slug]/route';
import { GET as image } from '@/app/api/og/pulse/[slug]/[format]/route';
import { pulseStorySlugs } from '../editorialPulse';
import { hasOnlyQueryParameters } from '../enterpriseApi';

const store = vi.hoisted(() => ({ findMany: vi.fn().mockResolvedValue([]) }));
vi.mock('@/lib/db', () => ({ db: { policyChange: store } }));
vi.mock('@/lib/rateLimit', async original => ({ ...await original<typeof import('@/lib/rateLimit')>(), rateLimit: () => null }));

function request(query: string) { return new NextRequest('https://example.test/api/fixture?' + query); }
type ReadRoute = (req: NextRequest) => Response | Promise<Response>;
const cases: [string, ReadRoute, string][] = [
  ['observatory', observatory, 'lang=en&lang=it'],
  ['publication readiness', readiness, 'future=on'],
  ['webhook conformance', conformance, 'format=other'],
  ['webhook verification examples', verification, 'type=other'],
  ['change brief', brief, 'risk=High&risk=Low'],
  ['policy report', req => report(req, { params: Promise.resolve({ policyId: 'legacy-id' }) }), 'lang=unknown'],
  ['story archive', req => pack(req, { params: Promise.resolve({ slug: pulseStorySlugs[0] }) }), 'lang=en&lang=it'],
  ['story card', req => image(req, { params: Promise.resolve({ slug: pulseStorySlugs[0], format: 'square' }) }), 'lang=unknown'],
  ['dashboard companies', companies, 'unused=1'], ['company comparison', compare, 'companyA=one&companyA=two&companyB=three'],
  ['risk matrix', matrix, 'documents=privacy&documents=terms'], ['change listing', changes, 'page=1&unused=2'],
  ['evidence status', evidence, 'documents=privacy&documents=privacy'], ['suspension', suspended, 'extra=x'],
  ['continuity', continuity, 'extra=x'], ['policy details', req => policy(req, { params: Promise.resolve({ id: 'legacy-id' }) }), 'extra=x'],
  ['coverage format', press, 'format=csv&format=json'], ['empty coverage format', press, 'format='],
];
it.each(cases)('rejects unknown or repeated fields on %s', async (_title, run, query) => {
  expect((await run(request(query))).status).toBe(400);
});
it.each(['companyId=a&industry=b', 'companyId=', 'industry=one&industry=two', 'industry=',
  'industry=' + 'x'.repeat(121), 'companyId=' + 'x'.repeat(129), 'companyId=a%0Ab',
])('rejects invalid Trends scope %s before selecting data', async query => {
  store.findMany.mockClear();
  expect((await trends(request(query))).status).toBe(400);
  expect(store.findMany).not.toHaveBeenCalled();
});
it.each(['', 'companyId=historical-company-1', 'industry=New%20sector'])(
  'keeps unscoped Trends, opaque IDs and operator-defined sectors usable', async query => {
    store.findMany.mockClear();
    expect((await trends(request(query))).status).toBe(200);
    expect(store.findMany).toHaveBeenCalledOnce();
  },
);
it('rejects duplicates for scalar enterprise filters', () => {
  expect(hasOnlyQueryParameters(new URLSearchParams('page=1&page=2'), ['page'])).toBe(false);
  expect(hasOnlyQueryParameters(new URLSearchParams('page=1'), ['page'])).toBe(true);
});

it('checks the public record UUID before creating a social card', async () => {
  const unknown = await changeCard(request(''), { params: Promise.resolve({ id: 'a'.repeat(36) }) });
  expect(unknown.status).toBe(404);
});

it('renders the editorial logo from the configured public brand origin', () => {
  const card = createElement(EditorialImageCard, { eyebrow: '', title: '', fact: '', asOf: '', boundary: '', footer: '' });
  expect(renderToStaticMarkup(card)).toContain('src="https://policywatcher.online/logo-mark.png"');
});
