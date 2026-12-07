import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateHostingerEnvironment, STAGING_ORIGIN, PRODUCTION_ORIGIN } from './hostinger-environment-gate.mjs';
import { validateInternalStudyConfiguration } from './validate-internal-study-config.cjs';

const bridge = fileURLToPath(new URL('../server.js', import.meta.url));
const fresh = () => randomBytes(32).toString('hex');
const validStudy = {
  version: 1, researchCutoff: '2026-01-01', datasets: { sample: [] }, sources: [], chapters: [],
  copy: { strings: {}, scenarioInterpretation: {}, recommendationItems: [], thesisItems: [], businessColumns: [], readinessCards: [], methodologyItems: [] },
};

test('runtime gate checks isolated staging, promotion freshness and conflicting deployment settings', () => {
  const sha = fresh();
  const environment = { POLICYWATCHER_DEPLOYMENT_TARGET: 'staging', APP_URL: STAGING_ORIGIN, NEXT_PUBLIC_APP_URL: STAGING_ORIGIN, ADMIN_USER: 'operator',
    ADMIN_PASSWORD: fresh(), API_SECRET: fresh(), ADMIN_SESSION_HMAC_SECRET: fresh(), INVESTOR_SESSION_HMAC_SECRET: fresh(),
    ADMIN_SESSION_VERSION: 'test', TRUSTED_CLIENT_IP_HEADER: 'x-test-client', POLICYWATCHER_RELEASE_SHA256: sha,
    DATABASE_URL: 'file:/tmp/policywatcher-staging/db.sqlite' };
  const evaluate = (target, variables) => validateHostingerEnvironment({ target, environment: variables, phase: 'runtime' });
  assert.deepEqual(evaluate('staging', environment).errors, []);
  assert.equal(evaluate('staging', { ...environment, SMTP_HOST: 'mail.example' }).ok, false);
  assert.equal(evaluate('staging', { ...environment, TRUST_PROXY_HEADERS: 'true' }).ok, false);
  assert.equal(evaluate('staging', { ...environment, DATABASE_URL: 'file:relative.db' }).ok, false);
  assert.equal(evaluate('unconfigured', environment).ok, false);
  assert.equal(validateHostingerEnvironment({ target: 'staging', phase: 'unknown', environment }).ok, false);
  const production = { ...environment, POLICYWATCHER_DEPLOYMENT_TARGET: 'production', DATABASE_URL: 'file:/fixture/domains/policywatcher.online/policywatcher-data/production.db',
    APP_URL: PRODUCTION_ORIGIN, NEXT_PUBLIC_APP_URL: PRODUCTION_ORIGIN, GEMINI_API_KEY: fresh(),
    POLICYWATCHER_STAGING_VERIFIED_SHA256: sha, POLICYWATCHER_STAGING_VERIFIED_AT: new Date().toISOString() };
  assert.deepEqual(evaluate('production', production).errors, []);
  assert.equal(evaluate('production', { ...production, POLICYWATCHER_STAGING_VERIFIED_SHA256: fresh() }).ok, false);
  assert.equal(evaluate('production', { ...production, POLICYWATCHER_STAGING_VERIFIED_AT: 'invalid' }).ok, false);
  const previousRelease = { ...production, POLICYWATCHER_STAGING_VERIFIED_AT: '2020-01-01T00:00:00.000Z' };
  assert.equal(evaluate('production', previousRelease).ok, true);
  assert.equal(validateHostingerEnvironment({ target: 'production', environment: previousRelease, phase: 'build' }).ok, false);
});

test('rejects absent, unreadable and malformed private study material without returning its contents', t => {
  const dir = mkdtempSync(join(tmpdir(), 'pw-study-bootstrap-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'study.json');
  const validate = () => validateInternalStudyConfiguration({ POLICYWATCHER_INTERNAL_STUDY_PATH: file });
  const denied = { message: 'Confidential study configuration is unavailable.' };
  assert.throws(() => validateInternalStudyConfiguration({}), denied);
  assert.throws(validate, denied);
  writeFileSync(file, '{');
  assert.throws(validate, denied);
  writeFileSync(file, JSON.stringify({ ...validStudy, datasets: { sample: false } }));
  assert.throws(validate, denied);
  writeFileSync(file, JSON.stringify(validStudy));
  assert.doesNotThrow(validate);
});

test('managed bridge selects its fallback scripts, passes the assigned port, and stops at the first failed gate', t => {
  const dir = mkdtempSync(join(tmpdir(), 'pw-bridge-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const app = join(dir, 'nodejs');
  const candidate = join(dir, '.builds', 'last-source');
  const scripts = join(candidate, 'scripts');
  const bin = join(candidate, 'node_modules', '.bin');
  mkdirSync(app); mkdirSync(scripts, { recursive: true }); mkdirSync(bin, { recursive: true });
  const study = join(dir, 'study.json'); writeFileSync(study, JSON.stringify(validStudy));
  const trace = join(dir, 'events');
  const env = { PATH: process.env.PATH, NODE_ENV: 'test', POLICYWATCHER_DEPLOYMENT_TARGET: 'staging',
    POLICYWATCHER_INTERNAL_STUDY_PATH: study, PORT: '3129', TRACE: trace };
  if (process.env.NODE_V8_COVERAGE) env.NODE_V8_COVERAGE = process.env.NODE_V8_COVERAGE;

  const start = (overrides = {}) => {
    rmSync(trace, { force: true });
    const child = spawnSync(process.execPath, ['-e',
      "require(process.argv[1]).start(process.argv[2], ({port}) => require('node:fs').appendFileSync(process.env.TRACE, 'listen:' + port + '\\n')).catch(e => { console.error(e.message); process.exitCode = 1; })",
      bridge, app], { cwd: dir, env: { ...env, ...overrides }, encoding: 'utf8' });
    return { status: child.status, error: child.stderr, events: existsSync(trace) ? readFileSync(trace, 'utf8').trim().split('\n') : [] };
  };
  assert.match(start({ PORT: '70000' }).error, /Invalid PORT/);
  assert.match(start().error, /environment gate not found/);
  writeFileSync(join(scripts, 'hostinger-environment-gate.mjs'), "import { appendFileSync } from 'node:fs'; appendFileSync(process.env.TRACE, process.argv.slice(2).join(' ') + '\\n'); if (process.env.STOP === 'environment') process.exitCode = 2;");
  assert.match(start().error, /Database preparation script not found/);
  writeFileSync(join(scripts, 'prepare-database.sh'), 'echo "schema:$POLICYWATCHER_SKIP_DB_BACKUP" >> "$TRACE"\ntest "$STOP" != schema\n');
  assert.match(start().error, /activation gate not found/);
  writeFileSync(join(scripts, 'gate-document-evidence-activation.ts'), '// activation is recorded by the fixture runner');
  assert.match(start().error, /activation runtime is unavailable/);
  writeFileSync(join(bin, 'tsx'), '#!/bin/sh\necho "activate:${1##*/}" >> "$TRACE"\ntest "$STOP" != activation\n', { mode: 0o700 });
  const order = ['--target staging --phase runtime', 'schema:1', 'activate:gate-document-evidence-activation.ts', 'listen:3129'];
  const success = start(); assert.equal(success.status, 0, success.error); assert.deepEqual(success.events, order);
  for (const [stop, depth] of [['environment', 1], ['schema', 2], ['activation', 3]]) {
    const rejected = start({ STOP: stop });
    assert.equal(rejected.status, 1); assert.deepEqual(rejected.events, order.slice(0, depth));
  }
});
