import { randomBytes } from 'node:crypto';
import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';
import { POST as verify } from '@/app/api/admin/decrypt-backup/route';
import { POST as backup } from '@/app/api/admin/export-encrypted/route';
import { POST as createPolicy, PATCH as patchPolicy, DELETE as deletePolicy } from '@/app/api/admin/policies/route';
import { DELETE as deleteCompany } from '@/app/api/admin/companies/route';
import { POST as grant } from '@/app/api/admin/investor-access/route';
import { PATCH as reliability } from '@/app/api/admin/source-reliability/route';
import { POST as discover, PATCH as review } from '@/app/api/admin/policy-discovery/route';
import { PATCH as inquiry } from '@/app/api/admin/inquiries/route';
import { POST as candidates } from '@/app/api/admin/source-onboarding/route';
import { PATCH as candidate } from '@/app/api/admin/source-onboarding/[itemId]/route';
import { POST as service } from '@/app/api/admin/vps-services/route';
import { MAX_VERIFY_BACKUP_BYTES } from '../backupTransport';

vi.mock('@/lib/adminAuth', () => ({ getSession: () => ({ valid: true, role: 'admin' }) }));
vi.mock('@/lib/rateLimit', async original => ({
  ...await original<typeof import('@/lib/rateLimit')>(), rateLimit: () => null,
}));

function request(body: string, method = 'POST', length?: number) {
  return new NextRequest('https://example.test/api/admin/fixture?id=fixture', { method, body,
    headers: length === undefined ? {} : { 'content-length': String(length) } });
}
type Handler = (req: NextRequest) => Promise<Response>;
const attempt: Handler = req => candidate(req, { params: Promise.resolve({ itemId: 'item' }) });

const cases: [string, Handler, string, string, number][] = [
  ['backup malformed JSON', backup, 'POST', '{', 400],
  ['backup extra property', backup, 'POST', JSON.stringify({ password: randomBytes(16).toString('hex'), alias: 1 }), 400],
  ['verification missing envelope', verify, 'POST', '{}', 400],
  ['verification wrong envelope type', verify, 'POST', '{"encryptedString":42,"password":"hello"}', 400],
  ['policy create company ID type', createPolicy, 'POST', '{"companyId":true}', 400],
  ['policy create invalid jurisdiction', createPolicy, 'POST', '{"companyId":"a","name":"A","type":"privacy","url":"https://example.test","jurisdiction":[]}', 400],
  ['policy patch invalid retrieval type', patchPolicy, 'PATCH', '{"id":"item","retrievalUrl":42}', 400],
  ['policy patch oversized note', patchPolicy, 'PATCH', JSON.stringify({ id: 'item', retrievalUrl: null, note: 'n'.repeat(501) }), 400],
  ['policy deletion malformed confirmation', deletePolicy, 'DELETE', 'null', 400],
  ['company deletion extra confirmation field', deleteCompany, 'DELETE', '{"confirmName":"A","confirmToken":"DELETE_COMPANY","reason":0}', 400],
  ['grant extra property', grant, 'POST', '{"recipientLabel":"Sample","scope":[]}', 400],
  ['source reliability issue ID type', reliability, 'PATCH', '{"issueId":true,"status":"Open"}', 400],
  ['discovery company ID too long', discover, 'POST', JSON.stringify({ companyId: 'x'.repeat(129) }), 400],
  ['candidate review decision', review, 'PATCH', '{"candidateId":"item","decision":"other"}', 400],
  ['inquiry note type', inquiry, 'PATCH', '{"inquiryId":"item","action":"reject","adminNote":[]}', 400],
  ['batch label too long', candidates, 'POST', JSON.stringify({ label: 'a'.repeat(121), text: 'sample' }), 400],
  ['onboarding unknown action', attempt, 'PATCH', '{"action":"other"}', 400],
  ['onboarding non-text note', attempt, 'PATCH', '{"action":"run-qa","note":42}', 400],
  ['renderer smoke ignores no extra fields', service, 'POST', '{"action":"smoke-render","serviceId":"renderer","version":"unused"}', 400],
  ['agent unexpected action', service, 'POST', '{"action":"unknown","serviceId":"agent"}', 400],
  ['agent update missing package identity', service, 'POST', '{"action":"update","serviceId":"agent"}', 400],
];
it.each(cases)('rejects %s', async (_title, run, method, json, expected) => {
  expect((await run(request(json, method))).status).toBe(expected);
});
it('bounds an encrypted verification upload before reading the body', async () => {
  expect((await verify(request('{}', 'POST', MAX_VERIFY_BACKUP_BYTES + 32 * 1024))).status).toBe(413);
});
it('measures bytes while reading policy metadata without a content-length header', async () => {
  expect((await createPolicy(request(' '.repeat(32 * 1024 + 1)))).status).toBe(413);
});
