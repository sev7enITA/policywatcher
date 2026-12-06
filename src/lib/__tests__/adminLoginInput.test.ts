import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';
import { POST } from '@/app/api/admin/auth/route';

vi.mock('@/lib/rateLimit', () => ({ rateLimit: () => null }));
vi.mock('@/lib/adminAccessLog', () => ({ recordAdminAccess: vi.fn() }));

it.each([
  ['invalid JSON', '{', 400],
  ['missing credential', '{}', 400],
  ['non-string username', '{"username":123,"password":"example"}', 400],
  ['non-string password', '{"username":"example","password":true}', 400],
  ['body larger than the limit', ' '.repeat(32 * 1024 + 1), 413],
])('rejects %s at the login route', async (_description, body, status) => {
  const request = new NextRequest('https://example.test/api/admin/auth', {
    method: 'POST', body: String(body),
  });
  expect((await POST(request)).status).toBe(status);
});
