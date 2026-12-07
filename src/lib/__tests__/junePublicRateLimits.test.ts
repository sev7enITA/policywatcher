import { NextRequest, NextResponse } from 'next/server';
import { expect, it, vi } from 'vitest';
import { rateLimit } from '@/lib/rateLimit';
import { GET as companies } from '@/app/api/companies/route';
import { GET as compare } from '@/app/api/compare/route';
import { GET as matrix } from '@/app/api/matrix/route';
import { GET as trends } from '@/app/api/trends/route';
import { GET as policy } from '@/app/api/policies/[id]/route';
import { GET as report } from '@/app/api/report/[policyId]/route';
import { POST as chat } from '@/app/api/chat/route';
import { POST as subscribe } from '@/app/api/subscribers/route';

vi.mock('@/lib/rateLimit', async original => ({
  ...await original<typeof import('@/lib/rateLimit')>(),
  rateLimit: vi.fn(),
}));

const routes = [
  { path: '/api/companies', bucket: 'public-companies', run: companies, max: 60 },
  { path: '/api/compare', bucket: 'public-compare', run: compare, max: 60 },
  { path: '/api/matrix', bucket: 'public-matrix', run: matrix, max: 60 },
  { path: '/api/trends', bucket: 'public-trends', run: trends, max: 60 },
  { path: '/api/policies/example', bucket: 'public-policy-detail', max: 60,
    run: (req: NextRequest) => policy(req, { params: Promise.resolve({ id: 'example' }) }) },
  { path: '/api/report/example', bucket: 'public-policy-report', max: 60,
    run: (req: NextRequest) => report(req, { params: Promise.resolve({ policyId: 'example' }) }) },
  { path: '/api/chat', bucket: 'chat', run: chat, max: 10 },
  { path: '/api/subscribers', bucket: 'subscribe', run: subscribe, max: 3 },
];

it.each(routes)('returns the configured limiter decision at $path', async ({ path, bucket, run, max }) => {
  const request = new NextRequest(new URL(path, 'https://example.test'), {
    method: ['chat', 'subscribe'].includes(bucket) ? 'POST' : 'GET',
  });
  const denied = new NextResponse(null, { status: 429 });
  vi.mocked(rateLimit).mockReturnValueOnce(denied);
  expect(await run(request)).toBe(denied);
  expect(rateLimit).toHaveBeenLastCalledWith(request, expect.objectContaining({ name: bucket, max }));
});
