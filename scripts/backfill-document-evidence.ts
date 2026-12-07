#!/usr/bin/env tsx

import { backfillReportDestination, writeBackfillReport } from './lib/backfillReport';
import { parseArgs } from 'node:util';
import { db } from '../src/lib/db';
import {
  DOCUMENT_EVIDENCE_BACKFILL_APPROVAL,
  runDocumentEvidenceBackfill,
} from '../src/lib/documentEvidenceMigration';

async function main(): Promise<void> {
  const { values: { apply, report: reportPath } } = parseArgs({ options: {
    apply: { type: 'boolean', default: false }, report: { type: 'string' },
  } });
  if (apply && process.env.POLICYWATCHER_DOCUMENT_EVIDENCE_BACKFILL_ACK !== DOCUMENT_EVIDENCE_BACKFILL_APPROVAL) {
    throw new Error(
      `Apply requires POLICYWATCHER_DOCUMENT_EVIDENCE_BACKFILL_ACK=${DOCUMENT_EVIDENCE_BACKFILL_APPROVAL}`,
    );
  }

  const destination = reportPath === undefined ? undefined : backfillReportDestination(reportPath);
  const report = await runDocumentEvidenceBackfill({ apply, client: db });
  if (destination) writeBackfillReport(destination, report);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (report.status === 'blocked') process.exitCode = 2;
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
