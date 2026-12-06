import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('stages an intact release once and detects a conflicting re-upload', async t => {
  const root = await mkdtemp(join(tmpdir(), 'pw-agent-staging-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const packages = join(root, 'packages');
  const log = join(root, 'log', 'operations.jsonl');
  // Run in a test-process-local sandbox even when the operator set their own paths.
  process.env.RENDERER_ROOT = root;
  process.env.RENDERER_PACKAGES_DIR = packages;
  process.env.AGENT_OPERATIONS_LOG = log;
  const { stageRendererPackage } = await import('./agent.mjs');
  const filename = 'PolicyWatcher-renderer-1.2.0-vps-2026-08-02.zip';
  const descriptor = content => ({
    filename, version: '1.2.0',
    sha256: createHash('sha256').update(content).digest('hex'),
    contentBase64: content.toString('base64'),
  });
  await writeFile(join(root, 'README.md'), 'Renderer release fixture\n');
  const content = execFileSync('zip', ['-q', '-', 'README.md'], { cwd: root });
  const release = descriptor(content);
  const staged = await stageRendererPackage(release);
  assert.equal(staged.reused, false);
  assert.equal(staged.bytes, content.length);
  assert.deepEqual(await readFile(join(packages, filename)), content);
  assert.equal((await stageRendererPackage(release)).reused, true);
  await assert.rejects(stageRendererPackage(descriptor(Buffer.from('different contents'))), /package_filename_conflict/);
  assert.deepEqual(await readdir(packages), [filename]);
  const events = (await readFile(log, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.equal(events.length, 1);
  assert.equal(events[0].sha256, release.sha256);
  assert.equal(events[0].type, 'package-upload');
});
