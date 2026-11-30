import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  applyReviewedPdfPositions,
  matchesReviewedPdfStructure,
  parseReviewedPdfStructure,
  projectReviewedPdfStructure,
  type PdfPageInput,
} from '../engine/reviewedPdfStructure';

const hash = (text: string | Buffer) => createHash('sha256').update(text).digest('hex');
const exactPositions = hash('first field in left column, second field in right column');
const signedPage = Buffer.from('%PDF-1.7 exact synthetic publisher evidence');
const clauses = ['Exporter March 5', 'Importer April 6'];
const pageText = clauses.join(' ');
const units = clauses.map(text => ({ textSha256: hash(text), occurrences: 1 }));
const position = { geometrySha256: exactPositions, widgetCount: 2, spans: ['Exporter', 'Importer', 'April 6', 'March 5'] };
const original = position.spans.join(' ');
const originalPage: PdfPageInput = { page: 1, backend: 'pdfjs', widgetCount: 2, text: original,
  textSha256: hash(original), normalizedTextSha256: hash(original), issues: ['pdf_widget_reading_order_unreviewed'] };
const manifest = { schemaVersion: 1, pages: [{
  page: 1, normalizedTextSha256: hash(pageText), units: [['form_row', 3, 0], ['form_row', 3, 1]],
  positioned: { geometrySha256: exactPositions, widgetCount: 2, runs: [[0, 7], [2, 5]] },
}] };

describe('reviewed PDF positions', () => {
  it('uses each bound span once and retains both the source and projected evidence', () => {
    const reviewed = parseReviewedPdfStructure(manifest, units);
    const captures = applyReviewedPdfPositions(reviewed, units, [originalPage], new Map([[1, position]]))!;
    expect(captures).toMatchObject([{ originalTextSha256: hash(original), textSha256: hash(pageText),
      geometrySha256: exactPositions, widgetCount: 2, issues: [] }]);
    const transcript = projectReviewedPdfStructure(reviewed, units, captures, signedPage, hash(signedPage));
    expect(transcript).toBe(clauses.join('\n\n'));
    expect(matchesReviewedPdfStructure(reviewed, units, captures, transcript!)).toBe(true);
    expect(matchesReviewedPdfStructure(reviewed, units, [originalPage], transcript!)).toBe(false);
    expect(projectReviewedPdfStructure(reviewed, units, captures, Buffer.from('%PDF-mutated'), hash(signedPage))).toBeNull();
  });

  it('holds a field move, missing or repeated span, and ambiguous visibility', () => {
    const reviewed = parseReviewedPdfStructure(manifest, units);
    for (const seen of [
      { ...position, geometrySha256: hash('same labels and dates but moved widgets') },
      { ...position, spans: position.spans.slice(1) },
      { ...position, spans: [...position.spans, position.spans.at(-1)!] },
      { ...position, spans: ['Exporter', 'Importer', 'March 5', 'April 6'] },
    ]) {
      expect(applyReviewedPdfPositions(reviewed, units, [originalPage], new Map([[1, seen]]))).toBeNull();
    }
    expect(applyReviewedPdfPositions(reviewed, units, [{ ...originalPage, issues: ['pdf_unreadable_glyph'] }],
      new Map([[1, position]]))).toBeNull();
    const duplicate = structuredClone(manifest);
    duplicate.pages[0].positioned.runs[1][1] = 7;
    expect(() => parseReviewedPdfStructure(duplicate, units)).toThrow('invalid_reviewed_pdf_structure');
  });
});
