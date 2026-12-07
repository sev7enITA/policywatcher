import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';
import { POST, CHAT_MAX_QUESTION_CHARS } from '@/app/api/chat/route';
import { parsePolicyChatReply } from '@/lib/policyChatReply';
import { db } from '@/lib/db';

vi.mock('@/lib/db', () => ({ db: { policy: { findMany: vi.fn() } } }));
vi.mock('@/lib/rateLimit', async original => ({
  ...await original<typeof import('@/lib/rateLimit')>(), rateLimit: () => null,
}));

it.each([
  { question: 'What changed?', policyIds: 'one' },
  { question: 'What changed?', policyIds: ['one', 42] },
  { question: 'What changed?', policyIds: [' '] },
  { question: 'What changed?', policyIds: ['a'.repeat(129)] },
  { question: 'a'.repeat(CHAT_MAX_QUESTION_CHARS + 1) },
])('rejects invalid selection or question before looking up policy context', async body => {
  const request = new NextRequest('https://example.test/api/chat', { method: 'POST', body: JSON.stringify(body) });
  expect((await POST(request)).status).toBe(400);
  expect(db.policy.findMany).not.toHaveBeenCalled();
});

it('decodes current and historical text replies before display or speech', () => {
  expect(parsePolicyChatReply({ answer: 'Earlier answer' })).toEqual({ answer: 'Earlier answer', contextPoliciesCount: 0, availablePoliciesCount: 0 });
  expect(parsePolicyChatReply({ answer: 'Updated', contextPoliciesCount: 2, availablePoliciesCount: 3 }).contextPoliciesCount).toBe(2);
  for (const payload of [null, { answer: [] }, { answer: '   ' }, { answer: 'OK', contextPoliciesCount: -1 }, { answer: 'OK', availablePoliciesCount: '2' }]) {
    expect(() => parsePolicyChatReply(payload)).toThrow();
  }
});
