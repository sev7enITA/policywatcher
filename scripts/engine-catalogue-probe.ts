/** Full configured catalogue, isolated acquisition/extraction only. No source approvals. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

async function main() {
  const [cataloguePath, directory] = process.argv.slice(2);
  const out = resolve(directory || '');
  const retainEntities = process.env.POLICYWATCHER_QA_RETAIN_ENTITIES === '1';
  const storageBudget = 768 * 1024 * 1024;
  let storedBytes = 0;
  if (!cataloguePath || !out.startsWith(resolve('output') + '/') || process.env.DATABASE_URL !== `file:${join(out, 'isolated.db')}`
    || process.env.POLICYWATCHER_ENGINE_PUBLICATION !== '0' || process.env.POLICYWATCHER_ENGINE_NOTIFICATIONS !== '0') throw new Error('isolated_probe_required');
  const catalogueText = await readFile(cataloguePath, 'utf8');
  // Packaged QA artifacts may run without Git metadata on the target host.
  const sourceRevision = process.env.POLICYWATCHER_QA_SOURCE_REVISION
    || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (!/^[a-f0-9]{40}$/.test(sourceRevision)) throw new Error('invalid_qa_source_revision');
  const catalogue = JSON.parse(catalogueText) as { rows: Array<{ id: string; retrievalUrl: string; url: string }> };
  if (!Array.isArray(catalogue.rows) || !catalogue.rows.length || catalogue.rows.length > 500 || new Set(catalogue.rows.map(r => r.id)).size !== catalogue.rows.length) throw new Error('invalid_catalogue');
  const endpoints = new Map<string, Set<string>>();
  for (const row of catalogue.rows) {
    const source = row.retrievalUrl || row.url, u = new URL(source);
    if (u.protocol !== 'https:' || u.username || u.password) throw new Error('invalid_source');
    u.hash = ''; const endpoint = u.href;
    const scopes = endpoints.get(endpoint) || new Set<string>(); scopes.add(source); endpoints.set(endpoint, scopes);
  }
  await mkdir(out, { recursive: false });
  const { acquireEngineTransport, hasLiveHostDrift, hasLivePathDrift, TransportIntegrityError } = await import('../src/lib/scraper');
  const { extractEngineBody } = await import('../src/lib/engine/acquisition');
  const { db } = await import('../src/lib/db');
  const hash = (body: string | Buffer) => createHash('sha256').update(body).digest('hex');
  const startedAt = new Date(), deadline = Date.now() + 30 * 60_000;
  const groups = new Map<string, Array<[string, Set<string>]>>();
  for (const item of endpoints) { const origin = new URL(item[0]).origin; const group = groups.get(origin) || []; group.push(item); groups.set(origin, group); }
  const queue = [...groups], rows: Array<Record<string, unknown>> = [];
  const durations: number[] = []; let attemptsTotal = 0, successfulEndpoints = 0, extractedScopes = 0;
  async function savePrivate(file: string, value: string | Buffer) {
    const length = Buffer.byteLength(value);
    if (storedBytes + length > storageBudget) throw new Error('probe_storage_budget_exhausted');
    storedBytes += length;
    await writeFile(join(out, file), value, { flag: 'wx', mode: 0o600 });
  }
  try {
    const worker = async () => {
      let group: typeof queue[number] | undefined;
      while ((group = queue.shift())) {
        let originHeld = false;
        for (const [url, scopes] of group[1]) {
          const id = hash(url).slice(0, 24), start = Date.now(), attempts: Array<Record<string, unknown>> = [];
          const scopeResults: Array<Record<string, unknown>> = [];
          let body: string | null = null, contentLanguage: string | undefined;
          if (!originHeld && Date.now() < deadline && storedBytes < storageBudget) {
            for (const kind of ['direct', 'http2'] as const) {
              if (Date.now() >= deadline || storedBytes >= storageBudget) break;
              const began = Date.now(); attemptsTotal++;
              try {
                const result = await acquireEngineTransport(url, kind);
                const file = `${id}-${kind}.body.txt`;
                const evidence = result.entityBytes;
                const entityFile = retainEntities && evidence?.length ? `${id}-${kind}.entity.bin` : null;
                if (entityFile && evidence) await savePrivate(entityFile, evidence);
                if (result.html) await savePrivate(file, result.html);
                const drift = hasLiveHostDrift(url, result.finalUrl, kind) || hasLivePathDrift(url, result.finalUrl, kind);
                attempts.push({ kind, observedAt: new Date().toISOString(), status: result.status, ok: result.ok, finalUrl: result.finalUrl,
                  drift, durationMs: Date.now() - began, validators: result.validators, retryAfterMs: result.retryAfterMs,
                  transportProof: result.transportProof, entityFile, entityBytes: evidence?.length ?? 0, entitySha256: evidence?.length ? hash(evidence) : null,
                  bodyBytes: Buffer.byteLength(result.html), bodyHash: hash(result.html), bodyFile: result.html ? file : null, error: result.error });
                if (result.status === 429 || result.status === 503) { originHeld = true; break; }
                if (result.ok && result.status === 200 && !drift) { body = result.html; contentLanguage = result.validators?.contentLanguage; successfulEndpoints++; break; }
              } catch (error) {
                attempts.push({ kind, observedAt: new Date().toISOString(), durationMs: Date.now() - began,
                  ...error instanceof TransportIntegrityError && { status: error.httpStatus, transportProof: error.transportProof },
                  error: error instanceof Error ? error.message : 'transport_failed' });
                if (error instanceof Error && error.message === 'probe_storage_budget_exhausted') break;
              }
              await new Promise(done => setTimeout(done, 1500));
            }
          }
          for (const source of scopes) {
            if (body === null) { scopeResults.push({ source, state: 'unavailable', reason: originHeld ? 'origin_backoff' : Date.now() >= deadline ? 'deadline' : storedBytes >= storageBudget ? 'probe_storage_budget_exhausted' : 'transport_rejected' }); continue; }
            try {
              const extraction = extractEngineBody(body, source, contentLanguage);
              const file = `${hash(source).slice(0, 24)}.extraction.json`;
              await savePrivate(file, JSON.stringify(extraction, null, 2));
              scopeResults.push({ source, state: 'held', extraction: 'completed', file, textHash: extraction.document.hash,
                textLength: extraction.document.text.length, blocks: extraction.document.blocks.length, language: extraction.language,
                reason: 'independent_completeness_and_source_contract_unreviewed' }); extractedScopes++;
            } catch (error) { scopeResults.push({ source, state: 'held', extraction: 'rejected', reason: error instanceof Error ? error.message : 'extraction_failed' }); }
          }
          const row = { id, url, durationMs: Date.now() - start, attempts, scopes: scopeResults };
          durations.push(row.durationMs); rows.push(row);
          await writeFile(join(out, `${id}.receipt.json`), JSON.stringify(row, null, 2), { flag: 'wx' });
          console.log(JSON.stringify({ completed: rows.length, total: endpoints.size, url, statuses: attempts.map(a => a.status || a.error), scopes: scopeResults.map(s => s.extraction || s.reason) }));
          await new Promise(done => setTimeout(done, 1500));
        }
      }
    };
    await Promise.all(Array.from({ length: 3 }, worker));
    durations.sort((a, b) => a - b);
    const report = { storedBytes, storageBudget, retainEntities, startedAt, completedAt: new Date(), durationMs: Date.now() - startedAt.getTime(),
      sourceCommit: sourceRevision, catalogueHash: hash(catalogueText),
      boundary: 'Configured catalogue acquisition/extraction; 3 workers, one request per origin at a time, 1.5s pacing, origin held after 429/503. No models, renderer, contracts, production DB or delivery. Does not establish 500 qualified daily completions or full-pipeline host capacity.',
      runtime: { node: process.version, platform: process.platform, architecture: process.arch },
      configuredPolicies: catalogue.rows.length, retrievalScopes: new Set(catalogue.rows.map(r => r.retrievalUrl || r.url)).size,
      httpEndpoints: endpoints.size, origins: groups.size, completedEndpoints: rows.length, attempts: attemptsTotal,
      successfulEndpoints, extractedScopes, sourceCompletenessQualified: false, productionQualified: false,
      endpointDurationMs: { p50: durations[Math.floor(durations.length * .5)], p95: durations[Math.min(durations.length - 1, Math.floor(durations.length * .95))] }, rows };
    await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  } finally { await db.$disconnect(); }
}
void main().catch(error => { console.error(error instanceof Error ? error.message : 'probe_failed'); process.exitCode = 1; });
