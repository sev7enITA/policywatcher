import { createHash } from 'node:crypto';
import type { PositionedPdfPage } from '../pdfPolicy';

const SHA256 = /^[a-f0-9]{64}$/;
const MAX_PAGES = 250;
const MAX_UNITS = 10_000;
const MAX_WORDS = 250_000;
const MAX_TEXT = 500_000;
const roles = ['heading', 'paragraph', 'numbered_clause', 'continued_clause', 'definition',
  'bullet', 'footer', 'address', 'form_instruction', 'form_row', 'footnote'] as const;
const LIGATURES = ['ff', 'fi', 'fl', 'ffi', 'ffl', 'st', 'st'];
const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

// The final slot addresses the already hashed unit in the attachment's independent inventory.
type ReviewedUnit = [role: typeof roles[number], wordCount: number, referenceUnit: number];
type ReviewedPosition = { geometrySha256: string; widgetCount: number; runs: number[][] };
type ReviewedPage = { page: number; normalizedTextSha256: string; units: ReviewedUnit[]; positioned?: ReviewedPosition };
export type ReviewedPdfStructure = { schemaVersion: 1; pages: ReviewedPage[] };
type ReferenceUnits = readonly { textSha256: string; occurrences: number }[];
type PageEvidence = {
  page: number; backend: 'pdfjs' | 'pdfium'; normalizedTextSha256?: string; widgetCount: number;
  geometrySha256?: string; originalTextSha256?: string;
};
export type PdfPageInput = PageEvidence & { text: string; textSha256: string; issues: string[] };

function exactFields(value: unknown, fields: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));
}

export function parseReviewedPdfStructure(value: unknown, referenceUnits: ReferenceUnits): ReviewedPdfStructure {
  function invalid(): never { throw new Error('invalid_reviewed_pdf_structure'); }
  if (!exactFields(value, ['schemaVersion', 'pages']) || value.schemaVersion !== 1
    || !Array.isArray(value.pages) || !value.pages.length || value.pages.length > MAX_PAGES) return invalid();
  let unitCount = 0;
  let wordCount = 0;
  let spanCount = 0;
  const occurrences = referenceUnits.map(unit => unit.occurrences);
  const pages = value.pages.map((page, index): ReviewedPage => {
    const fields = typeof page === 'object' && page && Object.hasOwn(page, 'positioned')
      ? ['page', 'normalizedTextSha256', 'units', 'positioned'] : ['page', 'normalizedTextSha256', 'units'];
    if (!exactFields(page, fields) || page.page !== index + 1
      || typeof page.normalizedTextSha256 !== 'string' || !SHA256.test(page.normalizedTextSha256)
      || !Array.isArray(page.units) || !page.units.length || unitCount + page.units.length > MAX_UNITS) return invalid();
    unitCount += page.units.length;
    const units = page.units.map((unit): ReviewedUnit => {
      if (!Array.isArray(unit) || unit.length !== 3) return invalid();
      const [role, count, index] = unit;
      if (!roles.includes(role) || !Number.isSafeInteger(count) || count < 1 || wordCount + count > MAX_WORDS
        || !Number.isSafeInteger(index) || !(occurrences[index] > 0)) return invalid();
      wordCount += count;
      occurrences[index]--;
      return [role, count, index];
    });
    const positioned = page.positioned;
    if (positioned === undefined) return { page: index + 1, normalizedTextSha256: page.normalizedTextSha256, units };
    if (!exactFields(positioned, ['geometrySha256', 'widgetCount', 'runs']) || typeof positioned.geometrySha256 !== 'string'
      || !SHA256.test(positioned.geometrySha256) || typeof positioned.widgetCount !== 'number'
      || !Number.isSafeInteger(positioned.widgetCount) || positioned.widgetCount < 0 || positioned.widgetCount > 250
      || !Array.isArray(positioned.runs) || positioned.runs.length !== units.length) return invalid();
    const indices = new Set<number>();
    let greatestIndex = -1;
    const runs = positioned.runs.map(run => {
      if (!Array.isArray(run) || !run.length || run.length > 5000) return invalid();
      return run.map((value, offset) => {
        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value >= 10_000
          || (offset === 0 && value % 2 !== 0)) return invalid();
        const ordinal = Math.floor(value / 2);
        if (indices.has(ordinal) || ++spanCount > 20_000) return invalid();
        indices.add(ordinal);
        greatestIndex = Math.max(greatestIndex, ordinal);
        return value;
      });
    });
    if (indices.size !== greatestIndex + 1 || positioned.widgetCount > indices.size) return invalid();
    return { page: index + 1, normalizedTextSha256: page.normalizedTextSha256, units,
      positioned: { geometrySha256: positioned.geometrySha256, widgetCount: positioned.widgetCount, runs } };
  });
  if (occurrences.some(remaining => remaining !== 0)) return invalid();
  return { schemaVersion: 1, pages };
}

export function normalizeReviewedPdfText(text: string): string {
  return text.normalize('NFC').replace(/[\uFB00-\uFB06]/gu, char => LIGATURES[char.charCodeAt(0) - 0xfb00])
    .replace(/\s+/gu, ' ').trim();
}

export const normalizedPdfTextSha256 = (text: string) => sha256(normalizeReviewedPdfText(text));

function samePage(expected: ReviewedPage, observed: PageEvidence | undefined): boolean {
  return !!observed && observed.page === expected.page
    && (expected.positioned
      ? observed.backend === 'pdfjs' && observed.widgetCount === expected.positioned.widgetCount
        && observed.geometrySha256 === expected.positioned.geometrySha256
        && typeof observed.originalTextSha256 === 'string' && SHA256.test(observed.originalTextSha256)
      : observed.widgetCount === 0 && !observed.geometrySha256)
    && (observed.backend === 'pdfjs' || observed.backend === 'pdfium')
    && observed.normalizedTextSha256 === expected.normalizedTextSha256;
}

/** Apply only reviewed ordering to an unchanged, fully observed set of PDF text and field positions. */
export function applyReviewedPdfPositions(expected: ReviewedPdfStructure, referenceUnits: ReferenceUnits, observed: PdfPageInput[],
  positions: ReadonlyMap<number, PositionedPdfPage>): PdfPageInput[] | null {
  if (observed.length !== expected.pages.length) return null;
  const result: PdfPageInput[] = [];
  for (const page of expected.pages) {
    const source = observed[page.page - 1], plan = page.positioned;
    if (!source || source.page !== page.page) return null;
    if (!plan) { result.push(source); continue; }
    const position = positions.get(page.page);
    if (!position || source.backend !== 'pdfjs' || source.widgetCount !== plan.widgetCount
      || position.widgetCount !== plan.widgetCount || position.geometrySha256 !== plan.geometrySha256
      || source.issues.some(issue => !['pdf_widget_reading_order_unreviewed', 'pdf_line_order_unreviewed'].includes(issue))) return null;
    const consumed = new Set<number>();
    const lines: string[] = [];
    for (const [index, run] of plan.runs.entries()) {
      let raw = '';
      for (const token of run) {
        const ordinal = Math.floor(token / 2);
        const span = position.spans[ordinal];
        if (span === undefined || consumed.has(ordinal)) return null;
        raw += (token % 2 ? ' ' : '') + span;
        consumed.add(ordinal);
      }
      const line = normalizeReviewedPdfText(raw);
      const [, words, reference] = page.units[index];
      if (!line || line.split(' ').length !== words || sha256(line) !== referenceUnits[reference]?.textSha256) return null;
      lines.push(line);
    }
    const text = lines.join(' ');
    if (consumed.size !== position.spans.length || sha256(text) !== page.normalizedTextSha256
      || /[\u0000\uFFFD]/u.test(text)) return null;
    result.push({ ...source, text, textSha256: sha256(text), normalizedTextSha256: sha256(text),
      originalTextSha256: source.textSha256, geometrySha256: position.geometrySha256, issues: [] });
  }
  return result;
}

/** Repartition the captured transcript at independently reviewed boundaries, without reordering text. */
export function projectReviewedPdfStructure(expected: ReviewedPdfStructure, referenceUnits: ReferenceUnits, observed: PdfPageInput[], bytes: Buffer,
  reviewedBytesSha256: string): string | null {
  if (observed.length !== expected.pages.length || bytes.subarray(0, 5).toString('ascii') !== '%PDF-'
    || createHash('sha256').update(bytes).digest('hex') !== reviewedBytesSha256) return null;
  const projected: string[] = [];
  for (const reference of expected.pages) {
    const capture = observed[reference.page - 1];
    if (!samePage(reference, capture) || capture.issues.some(issue =>
      issue !== 'pdf_alternate_reading_order_unreviewed' || capture.backend !== 'pdfium')) return null;
    const text = normalizeReviewedPdfText(capture.text);
    if (!text || sha256(text) !== reference.normalizedTextSha256 || /[\u0000\uFFFD]/u.test(text)) return null;
    const words = text.split(' ');
    let offset = 0;
    for (const [, wordCount, referenceUnit] of reference.units) {
      if (offset + wordCount > words.length) return null;
      const segment = words.slice(offset, offset + wordCount).join(' ');
      if (sha256(segment) !== referenceUnits[referenceUnit]?.textSha256) return null;
      projected.push(segment);
      offset += wordCount;
    }
    if (offset !== words.length) return null;
  }
  const text = projected.join('\n\n');
  return text.length <= MAX_TEXT ? text : null;
}

/** Verify the retained projection and fresh page evidence upon subsequent reads. */
export function matchesReviewedPdfStructure(expected: ReviewedPdfStructure, referenceUnits: ReferenceUnits, observed: PageEvidence[] | undefined,
  text: string): boolean {
  if (!Array.isArray(observed) || observed.length !== expected.pages.length || typeof text !== 'string'
    || !text || text.length > MAX_TEXT || /[\u0000\uFFFD]/u.test(text)) return false;
  const units = text.split('\n\n');
  let offset = 0;
  for (const reference of expected.pages) {
    if (!samePage(reference, observed[reference.page - 1])) return false;
    const page = units.slice(offset, offset + reference.units.length);
    if (page.length !== reference.units.length || sha256(page.join(' ')) !== reference.normalizedTextSha256) return false;
    for (const [index, [, wordCount, referenceUnit]] of reference.units.entries()) {
      const segment = page[index];
      if (normalizeReviewedPdfText(segment) !== segment || segment.split(' ').length !== wordCount
        || sha256(segment) !== referenceUnits[referenceUnit]?.textSha256) return false;
    }
    offset += page.length;
  }
  return offset === units.length;
}
