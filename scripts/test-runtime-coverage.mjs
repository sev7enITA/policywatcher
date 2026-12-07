// The native Node test runner and Chromium produce V8 execution ranges. Convert
// both to Istanbul statements using the original code and include untouched files.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from 'acorn';
import { convert } from 'ast-v8-to-istanbul';
import istanbul from 'istanbul-lib-coverage';
import report from 'istanbul-lib-report';
import reports from 'istanbul-reports';

const root = fileURLToPath(new URL('../', import.meta.url));
const scopes = ['browser-extension', 'renderer', 'vps-agent'];
const bootstrap = process.argv.includes('--bootstrap');
const output = join(root, 'coverage', bootstrap ? 'bootstrap' : 'runtimes');
const bootstrapSources = ['server.js', 'scripts/hostinger-environment-gate.mjs', 'scripts/hostinger-init-db.mjs',
  'scripts/hostinger-normalize-sqlite-datetimes.mjs', 'scripts/hostinger-detect-materialized-migrations.mjs',
  'scripts/prisma-active-schema.mjs', 'scripts/database-provider.mjs', 'scripts/validate-internal-study-config.cjs',
  'mobile/android-companion/plugins/withNativeBuildFlags.js'];
const temp = await mkdtemp(join(tmpdir(), 'pw-runtime-coverage-'));

async function sources(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory() && !['node_modules', 'fixtures', 'docs', 'tests', 'apple', 'coverage'].includes(entry.name)) {
      files.push(...await sources(path));
    } else if (entry.isFile() && /\.[cm]?js$/.test(entry.name) && !/\.(test|spec)\.[cm]?js$/.test(entry.name)) {
      files.push(path);
    }
  }
  return files;
}

function run(args, env) {
  const result = spawnSync(process.execPath, args, { cwd: root, env: { ...process.env, ...env }, stdio: 'inherit' });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, 'Runtime test did not complete successfully: ' + args.join(' '));
}

try {
  const raw = join(temp, 'v8');
  await mkdir(raw);
  for (const artifact of ['coverage-summary.json', 'lcov.info']) {
    await rm(join(output, artifact), { force: true });
  }
  const files = bootstrap ? bootstrapSources.map(file => join(root, file))
    : (await Promise.all(scopes.map(scope => sources(join(root, scope))))).flat();
  const scripts = new Map(files.map(file => [resolve(file), []]));
  if (bootstrap) {
    const env = { NODE_V8_COVERAGE: raw, DATABASE_URL: 'file:' + join(temp, 'bootstrap.db'), NODE_ENV: 'test' };
    run(['--test', 'mobile/android-companion/tests/nativeBuildFlags.test.cjs', 'scripts/test-hostinger-runtime.mjs'], env);
    run(['scripts/prisma-active-schema.mjs', 'schema-path'], env);
    run(['scripts/hostinger-init-db.mjs'], env);
    run(['scripts/hostinger-init-db.mjs'], env);
    run(['scripts/hostinger-detect-materialized-migrations.mjs'], env);
    run(['scripts/hostinger-normalize-sqlite-datetimes.mjs', '--apply'], env);
  } else {
    const serviceTests = (await Promise.all(['renderer', 'vps-agent'].map(async scope =>
      (await readdir(join(root, scope))).filter(file => file.endsWith('.test.mjs')).map(file => join(scope, file))
    ))).flat();
    run(['--test', 'scripts/test-extension-worker.mjs', ...serviceTests], { NODE_V8_COVERAGE: raw });
    run(['scripts/extension-browser-smoke.mjs'], {
      POLICYWATCHER_POPUP_COVERAGE: join(raw, 'popup.json'), POLICYWATCHER_EVIDENCE_DIR: process.env.POLICYWATCHER_EVIDENCE_DIR || temp,
    });
  }

  for (const entry of await readdir(raw)) {
    const { result } = JSON.parse(await readFile(join(raw, entry), 'utf8'));
    for (const record of result) {
      let file;
      if (record.url.startsWith('file://')) file = fileURLToPath(record.url);
      else if (record.url.startsWith('chrome-extension://') && new URL(record.url).pathname === '/popup.js') {
        file = join(root, 'browser-extension', 'popup.js');
      }
      scripts.get(file)?.push(record);
    }
  }

  const coverage = istanbul.createCoverageMap({});
  for (const [file, records] of scripts) {
    const code = await readFile(file, 'utf8');
    const ast = parse(code, { ecmaVersion: 'latest', sourceType: 'module', ranges: true });
    const unloaded = { functions: [{ functionName: '', isBlockCoverage: true,
      ranges: [{ startOffset: 0, endOffset: code.length, count: 0 }] }] };
    for (const record of records.length ? records : [unloaded]) {
      if (record.source !== undefined) assert.equal(record.source, code, 'Browser coverage source mismatch: ' + file);
      coverage.merge(await convert({ code, ast, coverage: { url: pathToFileURL(file).href, functions: record.functions } }));
    }
  }

  const summary = { total: coverage.getCoverageSummary().toJSON() };
  for (const file of coverage.files().sort()) {
    summary[relative(root, file)] = coverage.fileCoverageFor(file).toSummary().toJSON();
    console.log(relative(root, file), summary[relative(root, file)].statements);
  }
  await mkdir(output, { recursive: true });
  reports.create('lcovonly', { projectRoot: root }).execute(report.createContext({ dir: output, coverageMap: coverage }));
  await writeFile(join(output, 'coverage-summary.json'), JSON.stringify(summary, null, 2) + '\n');
  const { covered, total } = summary.total.statements;
  assert.ok(total > 0);
  if (!bootstrap) assert.ok(covered * 5 >= total * 4,
    `Extension and service coverage is below 80%: ${covered}/${total} statements`);
} finally {
  await rm(temp, { recursive: true, force: true });
}
