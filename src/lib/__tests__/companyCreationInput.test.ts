import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';
import { POST } from '@/app/api/admin/companies/route';
import { createCompanyAndStartDiscovery, validateCompanyWebsite } from '@/lib/companyOnboardingService';

vi.mock('@/lib/adminAuth', () => ({ getSession: () => ({ valid: true, role: 'admin' }) }));
vi.mock('@/lib/companyOnboardingService', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/companyOnboardingService')>(),
  createCompanyAndStartDiscovery: vi.fn().mockResolvedValue({}),
}));

const equivalent = { name: 'Café', slug: 'cafe', industry: 'Other', website: 'https://example.test', logo: '#123abc' };
const send = (body: string) => POST(new NextRequest('https://example.test/api/admin/companies', { method: 'POST', body }));

it.each([
  ['non-object', 'null', 400],
  ['wrong type', JSON.stringify({ ...equivalent, name: true }), 400],
  ['overlong name', JSON.stringify({ ...equivalent, name: 'a'.repeat(161) }), 400],
  ['overlong slug', JSON.stringify({ ...equivalent, slug: 'a'.repeat(81) }), 400],
  ['overlong industry', JSON.stringify({ ...equivalent, industry: 'a'.repeat(121) }), 400],
  ['blank name', JSON.stringify({ ...equivalent, name: ' ' }), 400],
  ['empty normalized slug', JSON.stringify({ ...equivalent, slug: '!!' }), 400],
  ['invalid logo', JSON.stringify({ ...equivalent, logo: 'unknown' }), 400],
  ['unexpected field', JSON.stringify({ ...equivalent, extra: true }), 400],
  ['oversized body', ' '.repeat(32769), 413],
])('rejects %s before scheduling discovery', async (_label, body, status) => {
  expect((await send(String(body))).status).toBe(status);
  expect(createCompanyAndStartDiscovery).not.toHaveBeenCalled();
});

it('passes the documented creation fields, including a hexadecimal logo, to onboarding', async () => {
  expect((await send(JSON.stringify(equivalent))).status).toBe(201);
  expect(createCompanyAndStartDiscovery).toHaveBeenCalledWith(equivalent, expect.any(Function));
});

it('accepts a legacy empty optional logo', async () => {
  expect((await send(JSON.stringify({ ...equivalent, logo: '' }))).status).toBe(201);
});

it('rejects a credential-bearing website before storage', () => {
  expect(() => validateCompanyWebsite('https://reader@example.test')).toThrow('INVALID_WEBSITE');
});
