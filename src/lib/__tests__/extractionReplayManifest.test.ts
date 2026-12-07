import { expect, it } from 'vitest';
import { parseExtractionReplayManifest } from '../../../scripts/lib/extractionReplayManifest';

const time = '2026-10-29T12:00:00.000Z';
const completed = { kind: 'direct', extraction: 'completed', bodyFile: 'source-direct.body.txt', bodyHash: 'a'.repeat(64), observedAt: time };
const row = { id: 'source', url: 'https://example.test/privacy', attempts: [completed] };
it('retains the first completed capture and accepts a failed acquisition receipt', () => {
  const failed = { kind: 'direct', observedAt: time, transportError: 'unavailable' };
  const rows = parseExtractionReplayManifest({ rows: [row, { ...row, id: 'other', attempts: [failed] }] });
  expect(rows[0].completed?.bodyFile).toBe(completed.bodyFile);
  expect(rows[1].completed).toBeNull();
});
it.each([
  { rows: [row, row] }, { rows: [{ ...row, attempts: null }] },
  { rows: [{ ...row, attempts: [{ ...completed, observedAt: '2026-02-31T12:00:00.000Z' }] }] },
  { rows: [{ ...row, attempts: [{ ...completed, bodyFile: 'other-direct.body.txt' }] }] },
  { rows: [{ ...row, attempts: [{ ...completed, extraction: 'typo' }] }] },
  { rows: [{ ...row, attempts: [{ ...completed, bodyHash: 'unknown' }] }] },
])('rejects invalid manifest metadata before creating replay outputs', value => {
  expect(() => parseExtractionReplayManifest(value)).toThrow();
});
