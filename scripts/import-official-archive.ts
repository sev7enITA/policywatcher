/** Usage: DATABASE_URL=... tsx scripts/import-official-archive.ts captures.json [--apply] */
import { createReadStream } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { importOfficialComparison, validateOfficialComparison, type OfficialComparison } from '../src/lib/officialArchive';

async function readManifest(filename: string): Promise<OfficialComparison[]> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of createReadStream(filename)) {
    size += chunk.length;
    if (size > 32 * 1024 * 1024) throw new Error('Capture manifest exceeds 32 MiB');
    chunks.push(chunk);
  }
  const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  if (!Array.isArray(value) || value.length > 100) throw new Error('Expected up to 100 comparisons');
  const pairs: OfficialComparison[] = [];
  for (const pair of value) {
    validateOfficialComparison(pair);
    pairs.push(pair);
  }
  return pairs;
}

async function main() {
  const [filename, apply, ...extra] = process.argv.slice(2);
  if (!filename || (apply !== undefined && apply !== '--apply') || extra.length > 0) {
    throw new Error('Expected a reviewed capture manifest and optional --apply');
  }
  const pairs = await readManifest(filename);
  if (!apply) { console.log(JSON.stringify({ dryRun: true, validPairs: pairs.length })); return; }
  const db = new PrismaClient();
  try {
    const created = await db.$transaction(async tx => {
      let count = 0;
      for (const pair of pairs) {
        const result = await importOfficialComparison(tx, pair);
        if (result.created) count++;
      }
      return count;
    }, { timeout: 120000 });
    console.log(JSON.stringify({ validPairs: pairs.length, created }));
  } finally { await db.$disconnect(); }
}
main().catch(() => { console.error('Archive import failed. Check the capture manifest and database configuration.'); process.exitCode = 1; });
