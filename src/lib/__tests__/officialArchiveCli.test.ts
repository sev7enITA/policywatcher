import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, expect, it } from 'vitest';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as {
  DatabaseSync: new (path: string) => {
    close(): void;
    exec(sql: string): void;
    prepare(sql: string): { get(): Record<string, unknown> | undefined; run(...values: string[]): unknown };
  };
};

const directory = mkdtempSync(join(tmpdir(), 'pw-archive-cli-'));
const database = join(directory, 'fixture.db');
const manifest = join(directory, 'captures.json');
const db = new DatabaseSync(database);

function capture(label: string) {
  const text = label.repeat(600);
  return { sourceUrl: 'https://example.test/notice', text, hash: createHash('sha256').update(text).digest('hex'),
    capturedAt: '2026-01-01T10:00:00Z', label, httpStatus: 200 };
}

const pair = { companySlug: 'sample', title: 'Privacy', documentType: 'privacy', jurisdiction: 'Global',
  archiveIndexUrl: 'https://example.test/archive', older: capture('before'), newer: capture('after') };

function apply(input: string | Buffer) {
  writeFileSync(manifest, input);
  return spawnSync(process.execPath, ['--import', 'tsx', 'scripts/import-official-archive.ts', manifest, '--apply'], {
    env: { ...process.env, DATABASE_URL: `file:${database}`, DIRECT_URL: `file:${database}` }, encoding: 'utf8',
  });
}

function changes() {
  return db.prepare('SELECT COUNT(*) AS n FROM Change').get()?.n;
}

beforeAll(() => {
  for (const migration of readdirSync('prisma/migrations', { withFileTypes: true })
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort()) {
    db.exec(readFileSync(join('prisma/migrations', migration, 'migration.sql'), 'utf8'));
  }
  db.prepare('INSERT INTO Company (id, name, slug, industry, website, updatedAt) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)')
    .run('sample-id', 'Example', 'sample', 'Other', 'https://example.test');
});
afterAll(() => { db.close(); rmSync(directory, { recursive: true, force: true }); });

it('rolls back changes when the second comparison cannot resolve its company', () => {
  expect(apply(JSON.stringify([pair, { ...pair, companySlug: 'absent' }])).status).toBe(1);
  expect(changes()).toBe(0);
});

it('rejects a manifest above the allowed pair count before persistence', () => {
  expect(apply(JSON.stringify(Array(101).fill(pair))).status).toBe(1);
  expect(changes()).toBe(0);
});

it('rejects a manifest above the allowed byte count', () => {
  expect(apply(' '.repeat(32 * 1024 * 1024) + '[]').status).toBe(1);
  expect(changes()).toBe(0);
});

it('rejects an invalid UTF-8 byte in a JSON string', () => {
  const segments = JSON.stringify([pair]).split('"Privacy"');
  const malformed = Buffer.concat([Buffer.from(segments[0] + '"'), Buffer.from([255]), Buffer.from('"' + segments[1])]);
  expect(apply(malformed).status).toBe(1);
  expect(changes()).toBe(0);
});

it('creates a valid archive comparison once across repeated imports', () => {
  const manifestJson = JSON.stringify([pair]);
  expect(JSON.parse(apply(manifestJson).stdout)).toMatchObject({ validPairs: 1, created: 1 });
  expect(JSON.parse(apply(manifestJson).stdout)).toMatchObject({ validPairs: 1, created: 0 });
  expect(changes()).toBe(1);
});
