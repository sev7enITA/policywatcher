import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

const mocks = vi.hoisted(() => ({
  diagnostics: vi.fn(),
  queryRawUnsafe: vi.fn(),
}));

vi.mock('@/lib/databaseConfig', () => ({
  getDatabaseDiagnostics: mocks.diagnostics,
}));
vi.mock('@/lib/db', () => ({
  db: { $queryRawUnsafe: mocks.queryRawUnsafe },
  databaseRuntimeConfiguration: Promise.resolve(0),
}));

import {
  buildEnvironmentReadiness,
  classifyDatabaseError,
  EXPECTED_DATABASE_MIGRATIONS,
  EXPECTED_POSTGRESQL_MIGRATIONS,
  EXPECTED_DATABASE_TABLES,
  getDatabaseReadinessReport,
} from '@/lib/databaseReadiness';

const healthyDiagnostics = {
  configured: true,
  provider: 'sqlite' as const,
  url: 'file:/tmp/policywatcher.db',
  filePath: '/tmp/policywatcher.db',
  directoryPath: '/tmp',
  directoryExists: true,
  directoryWritable: true,
  fileExists: true,
  fileReadable: true,
  fileWritable: true,
  fileSizeBytes: 11_284_480,
};

describe('database readiness report', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.diagnostics.mockResolvedValue(healthyDiagnostics);
  });

  it('keeps the runtime contract aligned with Prisma models and migration directories', () => {
    const schema = readFileSync('prisma/schema.prisma', 'utf8');
    const models = [...schema.matchAll(/^model\s+(\w+)\s+\{/gm)].map((match) => match[1]).sort();
    const migrations = readdirSync('prisma/migrations', { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();

    expect([...EXPECTED_DATABASE_TABLES].sort()).toEqual(models);
    expect([...EXPECTED_DATABASE_MIGRATIONS].sort()).toEqual(migrations);
    expect(readFileSync('src/lib/db.ts', 'utf8')).toContain(
      "$queryRawUnsafe<Array<Record<string, unknown>>>('PRAGMA busy_timeout = 5000')",
    );
  });

  it('reports ready only when integrity, schema, ledger and file access are current', async () => {
    mocks.queryRawUnsafe.mockImplementation(async (sql: string) => {
      if (sql.includes('sqlite_master')) {
        return [...EXPECTED_DATABASE_TABLES, '_prisma_migrations'].map((name) => ({ name }));
      }
      if (sql.includes('quick_check')) return [{ quick_check: 'ok' }];
      if (sql.includes('journal_mode')) return [{ journal_mode: 'wal' }];
      if (sql.includes('busy_timeout')) return [{ busy_timeout: 5000n }];
      if (sql.includes('foreign_keys')) return [{ foreign_keys: 1n }];
      if (sql.includes('page_count')) return [{ page_count: 3000n }];
      if (sql.includes('freelist_count')) return [{ freelist_count: 12n }];
      if (sql.includes('_prisma_migrations')) {
        return EXPECTED_DATABASE_MIGRATIONS.map((migration_name, index) => ({
          migration_name,
          finished_at: new Date(`2026-07-${String(20 + index).padStart(2, '0')}T10:00:00.000Z`),
          rolled_back_at: null,
        }));
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });

    const report = await getDatabaseReadinessReport();

    expect(report.status).toBe('ready');
    expect(report.integrity).toMatchObject({
      quickCheck: 'ok',
      journalMode: 'wal',
      busyTimeoutMs: 5000,
      foreignKeysEnabled: true,
      pageCount: 3000,
      freePageCount: 12,
    });
    expect(report.schema.missingTables).toEqual([]);
    expect(report.schema.missingMigrations).toEqual([]);
    expect(report.schema.lastAppliedMigration).toBe(EXPECTED_DATABASE_MIGRATIONS.at(-1));
    expect(report.database).not.toHaveProperty('url');
    const migrationQuery = mocks.queryRawUnsafe.mock.calls
      .map(([sql]) => String(sql))
      .find((sql) => sql.includes('_prisma_migrations'));
    expect(migrationQuery).toContain('ORDER BY migration_name ASC');
  });

  it('reports an unreadable file without issuing database queries', async () => {
    mocks.diagnostics.mockResolvedValue({
      ...healthyDiagnostics,
      fileReadable: false,
      fileWritable: false,
    });

    const report = await getDatabaseReadinessReport();

    expect(report.status).toBe('unavailable');
    expect(report.diagnosticCode).toBe('SQLITE_NOT_READABLE');
    expect(report.schema.missingTables).toEqual([...EXPECTED_DATABASE_TABLES]);
    expect(mocks.queryRawUnsafe).not.toHaveBeenCalled();
  });

  it('evaluates PostgreSQL with provider-specific schema, size and migration checks', async () => {
    mocks.diagnostics.mockResolvedValue({
      ...healthyDiagnostics,
      provider: 'postgresql',
      url: 'postgresql://redacted.invalid/policywatcher',
      filePath: null,
      directoryPath: null,
      directoryExists: false,
      directoryWritable: false,
      fileExists: false,
      fileReadable: false,
      fileWritable: false,
      fileSizeBytes: 0,
    });
    mocks.queryRawUnsafe.mockImplementation(async (sql: string) => {
      if (sql.includes('information_schema.tables')) {
        return [...EXPECTED_DATABASE_TABLES, '_prisma_migrations'].map((name) => ({ name }));
      }
      if (sql.includes('pg_database_size')) return [{ value: 21_000_000n }];
      if (sql.includes('_prisma_migrations')) {
        return EXPECTED_POSTGRESQL_MIGRATIONS.map((migration_name) => ({
          migration_name,
          finished_at: new Date('2026-08-19T12:00:00.000Z'),
          rolled_back_at: null,
        }));
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });

    const report = await getDatabaseReadinessReport();

    expect(report.status).toBe('ready');
    expect(report.database).toMatchObject({ provider: 'postgresql', filePath: null, fileSizeBytes: 21_000_000 });
    expect(report.database).not.toHaveProperty('url');
    expect(report.integrity).toMatchObject({
      quickCheck: 'not-measured',
      journalMode: 'postgresql',
      busyTimeoutMs: null,
      foreignKeysEnabled: null,
      pageCount: null,
      freePageCount: null,
    });
    expect(report.schema).toMatchObject({
      expectedMigrationCount: EXPECTED_POSTGRESQL_MIGRATIONS.length,
      appliedMigrationCount: EXPECTED_POSTGRESQL_MIGRATIONS.length,
      missingMigrations: [],
      lastAppliedMigration: EXPECTED_POSTGRESQL_MIGRATIONS.at(-1),
    });
  });

  it('uses bounded diagnostic codes instead of returning raw database errors', () => {
    expect(classifyDatabaseError({ code: 'P2021', message: 'sensitive detail' })).toBe('P2021');
    expect(classifyDatabaseError(new Error('database is locked'))).toBe('SQLITE_BUSY');
    expect(classifyDatabaseError(new Error('database disk image is malformed'))).toBe('SQLITE_CORRUPT');
    expect(classifyDatabaseError({ code: '40001' })).toBe('POSTGRES_SERIALIZATION_FAILURE');
    expect(classifyDatabaseError({ code: '40P01' })).toBe('POSTGRES_DEADLOCK');
    expect(classifyDatabaseError({ code: 'ECONNREFUSED' })).toBe('DATABASE_UNREACHABLE');
    expect(classifyDatabaseError(new Error('arbitrary internal statement'))).toBe('DATABASE_QUERY_FAILED');
  });

  it('returns a fixed eight-variable presence contract without exposing values', () => {
    const report = buildEnvironmentReadiness({
      NODE_ENV: 'test',
      GEMINI_API_KEY: 'sensitive-key',
      API_SECRET: '',
      ADMIN_SESSION_HMAC_SECRET: 'sensitive-admin-secret',
      INVESTOR_SESSION_HMAC_SECRET: 'sensitive-investor-secret',
      ADMIN_SESSION_VERSION: '1',
      DATABASE_URL: 'file:/private/database.db',
      SMTP_HOST: undefined,
      ADMIN_USER: 'admin@example.test',
    });

    expect(report).toMatchObject({ configuredCount: 6, expectedCount: 8 });
    expect(report.variables.map((variable) => variable.name)).toEqual([
      'GEMINI_API_KEY', 'API_SECRET', 'ADMIN_SESSION_HMAC_SECRET', 'INVESTOR_SESSION_HMAC_SECRET',
      'ADMIN_SESSION_VERSION', 'DATABASE_URL', 'SMTP_HOST', 'ADMIN_USER',
    ]);
    expect(report.variables.map((variable) => variable.status)).toEqual([
      'SET', 'NOT SET', 'SET', 'SET', 'SET', 'SET', 'NOT SET', 'SET',
    ]);
    expect(JSON.stringify(report)).not.toContain('sensitive');
    expect(JSON.stringify(report)).not.toContain('/private/database.db');
  });

  it('keeps the protected endpoint and interface read-only', () => {
    const route = readFileSync('src/app/api/admin/database-readiness/route.ts', 'utf8');
    const page = readFileSync('src/app/admin/database/page.tsx', 'utf8');
    expect(route).toContain('getSession(request)');
    expect(route).toContain("'Cache-Control': 'no-store, max-age=0'");
    expect(route).not.toContain('export async function POST');
    expect(page).toContain('Read-only production check');
    expect(page).toContain('Do not reset or replace the production database.');
  });
});
