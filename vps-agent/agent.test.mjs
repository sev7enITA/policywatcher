import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  decodePackageBase64,
  parseAgentCommand,
  isSafeArchiveEntry,
  waitForRendererReady,
  validatePackageFilename,
  validateSha256,
  validateVersion,
  versionDirectory,
} from './agent.mjs';

test('accepts only bounded renderer release metadata', () => {
  assert.equal(validateVersion('1.2.0'), true);
  assert.equal(validateVersion('../../root'), false);
  assert.equal(validateSha256('a'.repeat(64)), true);
  assert.equal(validateSha256('a'.repeat(63)), false);
  assert.equal(validatePackageFilename('PolicyWatcher-renderer-1.2.0-vps-2026-08-02.zip'), true);
  assert.equal(validatePackageFilename('PolicyWatcher-renderer-1.2.0-vps-2026-08-02.tar.gz'), false);
  assert.equal(validatePackageFilename('../renderer.zip'), false);
  assert.equal(validatePackageFilename('renderer.exe'), false);
});

test('strictly decodes base64 packages within the configured byte cap', () => {
  const source = Buffer.from('renderer-package');
  assert.deepEqual(decodePackageBase64(source.toString('base64'), source.length), source);
  assert.throws(() => decodePackageBase64('not base64', 100), /invalid_package_base64/);
  assert.throws(() => decodePackageBase64(source.toString('base64'), 3), /package_too_large/);
});

test('rejects traversal, secrets and ambiguous archive paths', () => {
  assert.equal(isSafeArchiveEntry('renderer/server.mjs'), true);
  assert.equal(isSafeArchiveEntry('../agent.mjs'), false);
  assert.equal(isSafeArchiveEntry('renderer/.env.production'), false);
  assert.equal(isSafeArchiveEntry('renderer\\..\\agent.mjs'), false);
});

test('waits for Renderer readiness after systemd reports the service started', async () => {
  let probes = 0;
  let sleeps = 0;
  const result = await waitForRendererReady({
    attempts: 4,
    intervalMs: 0,
    probe: async () => {
      probes += 1;
      return probes < 3 ? { ok: false, error: 'connection_refused' } : { ok: true, httpStatus: 200 };
    },
    sleep: async () => {
      sleeps += 1;
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.attempt, 3);
  assert.equal(probes, 3);
  assert.equal(sleeps, 2);
});

test('reports readiness failure only after exhausting the bounded attempts', async () => {
  let probes = 0;
  const result = await waitForRendererReady({
    attempts: 3,
    intervalMs: 0,
    probe: async () => {
      probes += 1;
      return { ok: false, error: 'connection_refused' };
    },
    sleep: async () => {},
  });

  assert.equal(result.ok, false);
  assert.equal(result.attempts, 3);
  assert.equal(probes, 3);
});

test('checks each signed operation payload before selecting an operation', () => {
  const update = { version: '1.2.3', sha256: 'a'.repeat(64) };
  assert.deepEqual(parseAgentCommand('/update', JSON.stringify(update)), update);
  assert.deepEqual(parseAgentCommand('/rollback', ''), {});
  for (const [path, body] of [['/update', '{}'], ['/backup', 'null'], ['/rollback', '{"version":"1"}'],
    ['/smoke-test', '[]'], ['/packages/upload', '{"filename":"sample.zip"}'], ['/backup', '{']]) {
    assert.throws(() => parseAgentCommand(path, body), { statusCode: 400 });
  }
});

test('selects an installed release directory for backup and rollback', async t => {
  const versions = await mkdtemp(join(tmpdir(), 'pw-versions-'));
  t.after(() => rm(versions, { recursive: true, force: true }));
  await mkdir(join(versions, '1.2.3'));
  await writeFile(join(versions, 'catalog'), 'release notes');
  await symlink(join(versions, '1.2.3'), join(versions, 'alias'));
  assert.equal(await versionDirectory(versions, '1.2.3'), await realpath(join(versions, '1.2.3')));
  for (const candidate of ['catalog', 'alias', 'missing', '', 'invalid version', null]) {
    await assert.rejects(versionDirectory(versions, candidate));
  }
});
