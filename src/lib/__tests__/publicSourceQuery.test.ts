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
import { hasOnlyQueryParameters } from '../enterpriseApi';

const store = vi.hoisted(() => ({ findMany: vi.fn().mockResolvedValue([]) }));
vi.mock('@/lib/db', () => ({ db: { policyChange: store } }));
vi.mock('@/lib/rateLimit', async original => ({ ...await original<typeof import('@/lib/rateLimit')>(), rateLimit: () => null }));

function request(query: string) { return new NextRequest('https://example.test/api/fixture?' + query); }
type ReadRoute = (req: NextRequest) => Response | Promise<Response>;
const cases: [string, ReadRoute, string][] = [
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
