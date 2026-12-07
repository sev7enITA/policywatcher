/** Offline inclusion audit of bounded saved captures. Never a completeness oracle. */
import { writeFile, mkdir, realpath } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { load } from 'cheerio';
import type { AnyNode } from 'domhandler';
import { digest } from '../src/lib/engine/document';
import { readBoundedEvidenceFile } from './lib/boundedEvidenceFile';

import { parseExtractionReplayManifest } from './lib/extractionReplayManifest';

async function main() {
  if (process.argv.length !== 4) throw new Error('expected_capture_and_output_directories');
  const [input, output] = process.argv.slice(2).map(p => resolve(p));
  const boundary = resolve('output') + '/';
  if (!input?.startsWith(boundary) || !output?.startsWith(boundary) || input === output
      || !process.env.DATABASE_URL?.startsWith('file:' + boundary)
      || process.env.POLICYWATCHER_ENGINE_PUBLICATION === '1' || process.env.POLICYWATCHER_ENGINE_NOTIFICATIONS === '1') throw new Error('isolated_replay_required');
  const inputRoot = await realpath(input), outputRoot = await realpath(resolve('output'));
  if (!inputRoot.startsWith(outputRoot + '/')) throw new Error('isolated_replay_required');
  const outputParent = await realpath(dirname(output));
  if (outputParent !== outputRoot && !outputParent.startsWith(outputRoot + '/')) throw new Error('isolated_replay_required');
  const bytes = await readBoundedEvidenceFile(join(inputRoot, 'results.json'), 5_000_000);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const captures = parseExtractionReplayManifest(JSON.parse(decoder.decode(bytes)));
  await mkdir(output, { recursive: false });
  const { extractEngineBody } = await import('../src/lib/engine/acquisition');
  const { engineExtractionProfileHash } = await import('../src/lib/engine/store');
  const { db } = await import('../src/lib/db');
  const normalize = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').trim();
  const rows = [];
  try {
    for (const row of captures) {
      const attempt = row.completed;
      if (!attempt) { rows.push({ id: row.id, result: 'no_successful_capture' }); continue; }
      const file = join(inputRoot, attempt.bodyFile);
      const html = decoder.decode(await readBoundedEvidenceFile(file, 5_000_000));
      if (digest(html) !== attempt.bodyHash) throw new Error('capture_integrity_failed');
      // No source contract is inferred or approved by this diagnostic.
      const body = extractEngineBody(html, row.url);
      const text = normalize(body.document.text), $ = load(html);
      const roots = $('main,article,[role="main"]').filter((_, node) => !$(node).parents('main,article,[role="main"]').length);
      const root = roots.length ? roots.first() : $('body');
      const seen = new Set<string>(); let checkedTextNodes = 0;
      const missing: Array<{ chars: number; sha256: string; tag?: string }> = [];
      function visit(node: AnyNode) {
        if (node.type === 'text') {
          const value = normalize(node.data);
          if (value.length < 12 || seen.has(value)) return;
          seen.add(value);
          const parent = $(node).parent();
          if (parent.closest('script,style,noscript,svg,nav,header,footer,[role="dialog"],button,form').length) return;
          checkedTextNodes++;
          if (!text.includes(value)) missing.push({ chars: value.length, sha256: digest(value), tag: parent[0]?.name });
        } else if ('children' in node) for (const child of node.children) visit(child);
      }
      root.each((_, node) => { visit(node); });
      await writeFile(join(output, `${row.id}.extraction.json`), JSON.stringify(body, null, 2));
      rows.push({ id: row.id, url: row.url, observedAt: attempt.observedAt, bodyHash: attempt.bodyHash,
        profileHash: engineExtractionProfileHash(row.url), textHash: body.document.hash, textChars: body.document.text.length,
        extraction: body.extraction, heuristicAudit: { explicitRoots: roots.length, checkedTextNodes, missingCount: missing.length, missing } });
    }
    const report = { generatedAt: new Date().toISOString(),
      boundary: 'Offline replay, no new observation. Deduplicated normalized text-node inclusion (>=12 characters) in first main/article/role-main, otherwise body; excludes known UI. Ignores occurrence counts and short/missing source text. Zero misses is not complete policy validation. No provider contract or public baseline changed.', rows };
    await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ sources: rows.length, output }));
  } finally { await db.$disconnect(); }
}
void main().catch(error => { console.error(error instanceof Error ? error.message : 'replay_failed'); process.exitCode = 1; });
