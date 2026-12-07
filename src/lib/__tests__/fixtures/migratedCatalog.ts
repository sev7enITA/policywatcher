import { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { vi } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as {
  DatabaseSync: new (path: string) => { exec(sql: string): void; close(): void };
};

export function createCatalogFixture() {
  const directory = mkdtempSync(join(tmpdir(), 'pw-public-knowledge-'));
  const path = join(directory, 'catalog.sqlite');
  const sql = new DatabaseSync(path);
  try {
    const root = join(process.cwd(), 'prisma/migrations');
    for (const migration of readdirSync(root).filter(name => /^\d/.test(name)).sort()) {
      sql.exec(readFileSync(join(root, migration, 'migration.sql'), 'utf8'));
    }
  } finally { sql.close(); }
  const client = new PrismaClient({ datasources: { db: { url: 'file:' + path } } });
  return { client, async close() {
    await client.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  } };
}

export async function operatorRequest(path: string, method: string, body?: Record<string, unknown>) {
  const { createSessionToken } = await import('../../adminAuth');
  vi.stubEnv('ADMIN_SESSION_HMAC_SECRET', randomUUID());
  vi.stubEnv('ADMIN_SESSION_VERSION', 'integration');
  const req = new NextRequest('https://catalog.example' + path, { method, body: body && JSON.stringify(body) });
  req.cookies.set('pw_admin_session', createSessionToken('admin')!);
  return req;
}
