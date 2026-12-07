import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';
import { GET } from '@/app/api/changes/route';

const store = vi.hoisted(() => ({ findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) }));
vi.mock('@/lib/db', () => ({ db: { policyChange: store, $transaction: () => [] } }));
vi.mock('@/lib/rateLimit', () => ({ rateLimit: () => null }));

it.each(['risk=Other', 'industry=unknown', 'company=unrecognised', 'kpi=unrecognised', 'q=ab',
  'from=2026-02-31', 'from=2026-07-04&to=2026-07-01', 'page=4abc', 'page=17&page=2', 'pageSize=51',
  'pageSize=50&page=2000000000',
])('rejects invalid public timeline filter %s before the database query', async query => {
  const response = await GET(new NextRequest('https://example.test/api/changes?' + query));
  expect(response.status).toBe(400);
  expect(store.findMany).not.toHaveBeenCalled();
});
it('keeps bounded, correctly ordered public filters', async () => {
  const response = await GET(new NextRequest('https://example.test/api/changes?from=2024-02-29&to=2024-03-01&risk=High&pageSize=50'));
  expect(response.status).toBe(200);
  expect(store.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 50, skip: 0 }));
});
