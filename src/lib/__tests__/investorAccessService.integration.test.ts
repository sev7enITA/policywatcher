import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInvestorSessionToken, hashInvestorMagicToken, INVESTOR_ACCESS_TTL_MS } from '../investorAccess';
import {
  createInvestorAccessGrant, listInvestorAccessGrants, redeemInvestorMagicToken,
  resolveInvestorSession, resolveInvestorSessionState, revokeInvestorAccessGrant,
} from '../investorAccessService';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as {
  DatabaseSync: new (path: string) => { exec(sql: string): void; close(): void };
};
let client: PrismaClient;
let directory: string;
const issued = new Date('2026-01-10T12:00:00Z');
const nextDay = new Date(issued.getTime() + 86_400_000);
const expires = new Date(issued.getTime() + INVESTOR_ACCESS_TTL_MS);

vi.mock('../db', () => ({ get db() { return client; } }));

beforeEach(() => {
  vi.stubEnv('INVESTOR_SESSION_HMAC_SECRET', randomBytes(32).toString('hex'));
  directory = mkdtempSync(join(tmpdir(), 'pw-investor-'));
  const path = join(directory, 'grants.db');
  const schema = new DatabaseSync(path);
  try {
    schema.exec(readFileSync('prisma/migrations/20260819120000_investor_magic_links/migration.sql', 'utf8'));
  } finally { schema.close(); }
  client = new PrismaClient({ datasources: { db: { url: 'file:' + path } } });
});
afterEach(async () => {
  await client?.$disconnect();
  rmSync(directory, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe('investor grant lifecycle with SQLite', () => {
  it('stores the digest, accounts for redemption and invalidates an issued session after revocation', async () => {
    const { grant, token } = await createInvestorAccessGrant('  Demo   reviewer ', issued);
    expect(grant).toMatchObject({ status: 'active', recipientLabel: 'Demo reviewer', expiresAt: expires.toISOString() });
    const row = await client.investorAccessGrant.findUniqueOrThrow({ where: { id: grant.id } });
    expect(row.tokenHash).toBe(hashInvestorMagicToken(token));
    expect(JSON.stringify(row)).not.toContain(token);
    expect(await redeemInvestorMagicToken(token, nextDay)).toMatchObject({ ok: true, grant: { id: grant.id } });
    expect(await listInvestorAccessGrants(nextDay)).toMatchObject([{ accessCount: 1, lastAccessedAt: nextDay.toISOString() }]);
    const session = createInvestorSessionToken(grant.id, expires, nextDay.getTime());
    expect(await resolveInvestorSession(session, nextDay)).toMatchObject({ id: grant.id });
    expect(await revokeInvestorAccessGrant(grant.id, nextDay)).toMatchObject({ status: 'revoked' });
    expect(await resolveInvestorSessionState(session, nextDay)).toEqual({ ok: false, reason: 'revoked' });
    expect(await revokeInvestorAccessGrant(grant.id, nextDay)).toBeNull();
    expect(await redeemInvestorMagicToken(token, nextDay)).toEqual({ ok: false, reason: 'revoked' });
    const audit = await client.investorAccessEvent.findMany({ where: { grantId: grant.id } });
    expect(audit.map(entry => entry.event).sort()).toEqual(['create', 'denial', 'redeem', 'revoke']);
    expect(JSON.stringify(audit)).not.toContain(token);
    expect((await listInvestorAccessGrants(nextDay))[0]?.accessCount).toBe(1);
  });

  it('declines redemption exactly at expiry and records the reason without incrementing access', async () => {
    const { grant, token } = await createInvestorAccessGrant('Evaluation team', issued);
    expect(await redeemInvestorMagicToken(token, expires)).toEqual({ ok: false, reason: 'expired' });
    expect(await listInvestorAccessGrants(expires)).toMatchObject([{ status: 'expired', accessCount: 0 }]);
    expect(await revokeInvestorAccessGrant(grant.id, expires)).toBeNull();
    expect(await client.investorAccessEvent.count({ where: { event: 'denial', detail: 'expired_grant' } })).toBe(1);
  });

  it('rejects empty labels and unknown references without issuing grants or sessions', async () => {
    await expect(createInvestorAccessGrant(' ', issued)).rejects.toThrow('INVALID_RECIPIENT_LABEL');
    const unknown = randomBytes(32).toString('base64url');
    expect(await redeemInvestorMagicToken(unknown, issued)).toEqual({ ok: false, reason: 'invalid' });
    expect(await resolveInvestorSession(null, issued)).toBeNull();
    const session = createInvestorSessionToken('absent', expires, issued.getTime());
    expect(await resolveInvestorSessionState(session, nextDay)).toEqual({ ok: false, reason: 'invalid' });
    expect(await listInvestorAccessGrants(issued)).toEqual([]);
    const denial = await client.investorAccessEvent.findFirstOrThrow();
    expect(denial).toMatchObject({ event: 'denial', detail: 'invalid_token', grantId: null });
    expect(JSON.stringify(denial)).not.toContain(unknown);
  });
});
