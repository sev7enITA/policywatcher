/** Usage: DATABASE_URL=... tsx scripts/import-official-archive.ts captures.json [--apply] */
import fs from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { importOfficialComparison, validateOfficialComparison, type OfficialComparison } from '../src/lib/officialArchive';
async function main() {
  const input = process.argv[2];
  if (!input) throw new Error('A reviewed capture manifest is required');
  const pairs = JSON.parse(fs.readFileSync(input, 'utf8')) as OfficialComparison[];
  if (!Array.isArray(pairs)) throw new Error('Expected an array of comparisons');
  let validPairs = 0;
  for (const pair of pairs) {
    validateOfficialComparison(pair);
    validPairs++;
  }
  if (!process.argv.includes('--apply')) { console.log(JSON.stringify({ dryRun: true, validPairs })); return; }
  const db = new PrismaClient();
  try {
    let created = 0;
    for (const pair of pairs) {
      const result = await db.$transaction(tx => importOfficialComparison(tx, pair), { timeout: 30000 });
      if (result.created) created++;
    }
    console.log(JSON.stringify({ validPairs, created }));
  }
  finally { await db.$disconnect(); }
}
main().catch(() => { console.error('Archive import failed. Check the capture manifest and database configuration.'); process.exitCode = 1; });
