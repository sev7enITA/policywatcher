import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';

async function bindLocal(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

async function makeRelease(root, version) {
  const dir = join(root, 'source-' + version);
  await mkdir(dir);
  const manifest = { product: 'PolicyWatcher Renderer', version };
  const pkg = { name: 'policywatcher-renderer', version };
  await Promise.all([
    writeFile(join(dir, 'server.mjs'), '// local test release ' + version),
    writeFile(join(dir, 'package.json'), JSON.stringify(pkg)),
    writeFile(join(dir, 'package-lock.json'), JSON.stringify(pkg)),
    writeFile(join(dir, 'release-manifest.json'), JSON.stringify(manifest)),
  ]);
  const bytes = execFileSync('zip', ['-q', '-', 'server.mjs', 'package.json', 'package-lock.json', 'release-manifest.json'], { cwd: dir });
  return { filename: 'PolicyWatcher-renderer-' + version + '-vps-2026-12-07.zip',
    version, sha256: createHash('sha256').update(bytes).digest('hex'), contentBase64: bytes.toString('base64') };
}

test('operator can install, update, back up and restore a renderer release in a temporary installation', { timeout: 45_000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'pw-agent-lifecycle-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const probe = createServer();
  const agentPort = await bindLocal(probe);
  await new Promise(resolve => probe.close(resolve));
  const serviceSecret = randomBytes(32).toString('hex');
  let smokeFailures = 0;
  const renderer = createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/healthz') return res.end(JSON.stringify({ ok: true }));
    assert.equal(req.headers.authorization, 'Bearer ' + serviceSecret);
    if (smokeFailures > 0) {
      --smokeFailures;
      res.statusCode = 503;
      return res.end(JSON.stringify({ error: 'maintenance' }));
    }
    res.end(JSON.stringify({ html: '<p>' + 'local policy text '.repeat(12) + '</p>', status: 200 }));
  });
  const rendererPort = await bindLocal(renderer);
  t.after(() => new Promise(resolve => renderer.close(resolve)));
  const secret = randomBytes(32).toString('hex');
  const rendererOrigin = 'http://127.0.0.1:' + rendererPort;
  const agent = spawn(process.execPath, [fileURLToPath(new URL('./agent.mjs', import.meta.url))], {
    env: { PATH: process.env.PATH, NODE_V8_COVERAGE: process.env.NODE_V8_COVERAGE,
      HOST: '127.0.0.1', PORT: String(agentPort), RENDERER_ROOT: root, VPS_AGENT_SECRET: secret,
      RENDERER_SECRET: serviceSecret, RENDERER_HEALTH_URL: rendererOrigin + '/healthz',
      RENDERER_RENDER_URL: rendererOrigin + '/render', AGENT_SMOKE_URL: 'https://example.test/policy',
      SYSTEMCTL_BIN: '/usr/bin/true', NPM_BIN: '/usr/bin/true', BACKUP_RETENTION: '1' },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const exited = once(agent, 'exit');
  t.after(async () => { if (agent.exitCode === null && agent.signalCode === null) agent.kill('SIGTERM'); await exited; });
  const startup = await Promise.race([once(agent.stdout, 'data'), exited]);
  assert.match(String(startup[0]), /Listening on 127\.0\.0\.1/);

  async function request(path, data, status = 200) {
    const method = data === undefined ? 'GET' : 'POST';
    const body = data === undefined ? '' : JSON.stringify(data);
    const timestamp = new Date().toISOString();
    const nonce = randomUUID();
    const digest = createHash('sha256').update(body).digest('hex');
    const signature = createHmac('sha256', secret).update([method, path, timestamp, nonce, digest].join('\n')).digest('hex');
    const response = await fetch('http://127.0.0.1:' + agentPort + path, { method,
      headers: { 'x-policywatcher-timestamp': timestamp, 'x-policywatcher-nonce': nonce,
        'x-policywatcher-signature': signature, 'content-type': 'application/json' },
      body: method === 'POST' ? body : undefined });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }

  async function install(version, expected) {
    const release = await makeRelease(root, version);
    const staged = await request('/packages/upload', release, 201);
    assert.equal(staged.reused, false);
    const receipt = await request('/update', { version, sha256: release.sha256 }, 202);
    for (let attempt = 0; attempt < 160; ++attempt) {
      const current = await request('/status');
      if (current.lastOperation?.operationId === receipt.operationId && !current.locked) {
        assert.equal(current.lastOperation.status, expected);
        return current;
      }
      await delay(50);
    }
    assert.fail('Timed out waiting for operation ' + receipt.operationId);
  }
  assert.equal((await request('/healthz')).state, 'ready');
  assert.equal((await request('/version')).service, 'policywatcher-vps-agent');
  assert.equal((await install('1.0.0', 'ok')).renderer.current.version, '1.0.0');
  assert.equal((await install('1.1.0', 'ok')).renderer.current.version, '1.1.0');
  const backup = await request('/backup', {});
  assert.equal(backup.currentVersion, '1.1.0');
  assert.deepEqual(await readdir(join(root, 'backups')), [backup.backup]);
  assert.match(execFileSync('tar', ['-tzf', backup.path], { encoding: 'utf8' }), /server\.mjs/);
  const rolled = await request('/rollback', {});
  assert.equal(rolled.version, '1.0.0');
  smokeFailures = 1;
  const recovered = await install('1.2.0', 'rolled_back');
  assert.equal(recovered.renderer.current.version, '1.0.0');
  assert.equal(basename(await realpath(join(root, 'current'))), '1.0.0');
  assert.equal(JSON.parse(await readFile(join(root, 'agent-state/state.json'), 'utf8')).state, 'ready');
  const ledger = (await request('/logs')).lines.map(line => JSON.parse(line));
  assert.ok(ledger.some(event => event.type === 'rollback' && event.automatic && event.status === 'ok'));
});
