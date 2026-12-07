import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const requireFromRoot = createRequire(join(process.cwd(), 'package.json'));
const yaml: { load: (source: string) => { permissions: unknown; jobs: { scorecard: { permissions: unknown } } } }
  = requireFromRoot('js-yaml');
const ignoreFiles: () => { add: (patterns: string) => { ignores: (filename: string) => boolean } }
  = requireFromRoot('ignore');

function packagesIn(path: string): Record<string, { name?: string; version?: string; link?: boolean }> {
  return JSON.parse(readFileSync(path, 'utf8')).packages;
}

it.each([
  ['postcss', '8.4.31'],
  ['deepmerge-ts', '7.1.5'],
  ['minimatch', '10.2.6'],
])('keeps the previously remediated %s version out of all root lockfile paths', (name, oldVersion) => {
  const versions = Object.entries(packagesIn('package-lock.json'))
    .filter(([path, pkg]) => path.endsWith('/' + name) || pkg.name === name)
    .map(([, pkg]) => pkg.version);
  expect(versions).not.toContain(oldVersion);
});

it('keeps the retired decoder out of the shipped mobile dependency tree', () => {
  const versions = Object.entries(packagesIn('mobile/android-companion/package-lock.json'))
    .filter(([path, pkg]) => path.endsWith('/decode-uri-component') || pkg.name === 'decode-uri-component')
    .filter(([, pkg]) => !pkg.link)
    .map(([, pkg]) => pkg.version);
  expect(versions).not.toContain('0.2.2');
});

it('grants Scorecard publishing permissions on the individual job', () => {
  const workflow = yaml.load(readFileSync('.github/workflows/scorecard.yml', 'utf8'));
  expect(workflow.permissions).toBe('read-all');
  expect(workflow.jobs.scorecard.permissions).toMatchObject({ contents: 'read', 'id-token': 'write', 'security-events': 'write' });
});

it('keeps the retired admin environment inspector out of Next app routes', () => {
  for (const extension of ['ts', 'tsx', 'js', 'jsx']) {
    expect(existsSync('src/app/api/admin/debug-env/route.' + extension)).toBe(false);
  }
});

it('excludes local databases, secrets and Git history from the demo Docker build context', () => {
  const rules = ignoreFiles().add(readFileSync('.devcontainer/demo.Dockerfile.dockerignore', 'utf8'));
  for (const path of ['prisma/demo.db', 'backup/archive.sqlite', 'credentials/private.pem', '.env.local', '.git/config']) {
    expect(rules.ignores(path), path).toBe(true);
  }
  expect(rules.ignores('prisma/schema.prisma')).toBe(false);
});

it('completes SQLite initialization without printing its database directory', () => {
  const directory = mkdtempSync(join(tmpdir(), 'pw-db-logging-'));
  try {
    const run = spawnSync(process.execPath, ['scripts/hostinger-init-db.mjs'], {
      env: { ...process.env, DATABASE_URL: 'file:' + join(directory, 'fixture.db') }, encoding: 'utf8',
    });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain('Database schema is ready.');
    expect(run.stdout + run.stderr).not.toContain(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
