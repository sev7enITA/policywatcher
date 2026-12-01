import { createHash } from 'node:crypto';
import { diffArrays } from 'diff';
import { assessCoverage, parseCoverageInventory, type CoverageReceipt, type CoverageEvidence, type ReviewedCoverageInventory } from './coverage';

export const ENGINE_SCHEMA = 'pw-engine-6.0.0-alpha.1';
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const normalized = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

export interface DocumentBlock {
  id: string;
  kind: 'heading' | 'paragraph' | 'list' | 'table';
  section: string[];
  text: string;
  start: number;
  end: number;
}
export interface StructuredDocument {
  schema: typeof ENGINE_SCHEMA;
  hash: string;
  text: string;
  blocks: DocumentBlock[];
}

/** Offsets are UTF-16 offsets into the exact frozen extraction, never model offsets. */
export function structureDocument(text: string): StructuredDocument {
  if (!text || text.length > 500_000) throw new Error('document_size_out_of_bounds');
  const blocks: DocumentBlock[] = [];
  const occurrences = new Map<string, number>();
  const sections: string[] = [];
  // Keep original line endings and UTF-16 positions; only paragraphs join wrapped lines.
  const lines = [...text.matchAll(/[^\r\n]+|\r\n|\r|\n/g)];
  const chunks: Array<{ start: number; end: number; paragraph: boolean }> = [];
  let paragraph: { start: number; end: number; paragraph: boolean } | null = null;
  let previousLineEnd = -1;
  for (const line of lines) {
    if (/^[\r\n]+$/.test(line[0])) continue;
    const body = line[0].trim();
    if (!body) { paragraph = null; continue; }
    const start = line.index + line[0].length - line[0].trimStart().length;
    const end = start + body.length;
    const isParagraph = !/^(#{1,6}\s|\||[-*+]\s|\d+[.)]\s)/.test(body);
    const gap = previousLineEnd < 0 ? '' : text.slice(previousLineEnd, start);
    const blankLine = (gap.match(/\r\n|\r|\n/g) || []).length > 1;
    if (isParagraph && paragraph && !blankLine) paragraph.end = end;
    else {
      paragraph = isParagraph ? { start, end, paragraph: true } : null;
      chunks.push(paragraph || { start, end, paragraph: false });
    }
    previousLineEnd = end;
  }
  for (const chunk of chunks) {
    const start = chunk.start;
    const body = text.slice(start, chunk.end);
    const heading = /^(#{1,6})\s+(.+)/.exec(body);
    const kind = heading ? 'heading' : body.startsWith('|') ? 'table' : /^(?:[-*+]|\d+[.)])\s/.test(body) ? 'list' : 'paragraph';
    if (heading) {
      sections.length = Math.min(sections.length, heading[1].length - 1);
      sections.push(heading[2]);
    }
    // A repeated value in another row or section remains a distinct occurrence.
    const key = digest(JSON.stringify([kind, sections, body.replace(/^#{1,6}\s+/, '')]));
    const ordinal = occurrences.get(key) || 0;
    occurrences.set(key, ordinal + 1);
    blocks.push({ id: `${key.slice(0, 24)}:${ordinal}`, kind, section: [...sections], text: body,
      start, end: start + body.length });
  }
  if (blocks.length > 10_000) throw new Error('document_structure_budget_exceeded');
  return { schema: ENGINE_SCHEMA, text, hash: digest(text), blocks };
}

export interface ReviewedExclusion {
  /** Exactly one non-document UI node, pinned to reviewed serialized DOM bytes. */
  selector: string;
  htmlSha256: string;
  purpose: 'non_document_ui';
  dialogHeadings?: string[];
  reviewNote: string;
}
export interface ReviewedDocumentScope {
  /** One full document region. URL fragments retain their own boundary rules. */
  selector: string;
  reviewNote: string;
  outsideUi: Array<{ selector: string; htmlSha256: string }>;
}
export interface ReviewedHeaderMetadata {
  /** A retained publisher metadata node. The whole header is reviewed only after separate UI exclusions. */
  kind?: 'authored_header';
  selector: string;
  htmlSha256: string;
  reviewNote: string;
}
export interface ReviewedSelfLinkAlias {
  /** Two exact destinations with independent publisher evidence of equivalence. */
  sourceHref: string;
  inventoryHref: string;
  evidenceSha256: string;
}
export interface SourceContract {
  schemaVersion: 1;
  /** Exact approved retrieval URL, including the document fragment. */
  sourceUrl: string;
  titleAliases: string[];
  requiredHeadings: string[];
  terminalText: string;
  language: 'en' | 'it';
  minimumChars: number;
  maximumChars: number;
  preferredTransport: 'direct' | 'rendered';
  reviewedExclusions?: ReviewedExclusion[];
  reviewedDocumentScope?: ReviewedDocumentScope;
  reviewedHeaderMetadata?: ReviewedHeaderMetadata | ReviewedHeaderMetadata[];
  reviewedSelfLinkAliases?: ReviewedSelfLinkAlias[];
  completenessInventory?: ReviewedCoverageInventory;
  reviewedAt: string;
  reviewNote: string;
}

export function parseSourceContract(value: unknown): SourceContract {
  if (!value || typeof value !== 'object') throw new Error('invalid_source_contract');
  const c = value as SourceContract;
  const strings = (v: unknown, max: number) => Array.isArray(v) && v.length > 0 && v.length <= max
    && v.every(x => typeof x === 'string' && x.trim().length > 0 && x.length <= 300);
  let url: URL;
  try { url = new URL(c.sourceUrl); } catch { throw new Error('invalid_contract_url'); }
  if (c.schemaVersion !== 1 || !['http:', 'https:'].includes(url.protocol) || url.username || url.password
      || !strings(c.titleAliases, 12) || !strings(c.requiredHeadings, 100)
      || typeof c.terminalText !== 'string' || c.terminalText.trim().length < 10 || c.terminalText.length > 1000
      || !['en', 'it'].includes(c.language) || !['direct', 'rendered'].includes(c.preferredTransport)
      || !Number.isInteger(c.minimumChars) || c.minimumChars < 100
      || !Number.isInteger(c.maximumChars) || c.maximumChars > 500_000 || c.maximumChars < c.minimumChars
      || !Number.isFinite(Date.parse(c.reviewedAt))
      || typeof c.reviewNote !== 'string' || c.reviewNote.trim().length < 10 || c.reviewNote.length > 2000) {
    throw new Error('invalid_source_contract');
  }
  if (c.reviewedExclusions !== undefined && (!Array.isArray(c.reviewedExclusions) || c.reviewedExclusions.length > 20
      || c.reviewedExclusions.some(e => !e || typeof e.selector !== 'string' || !e.selector.trim() || e.selector.length > 300
        || /:(?:has|contains|matches|not)\s*\(/i.test(e.selector) || !/^[a-f0-9]{64}$/.test(e.htmlSha256)
        || (e.dialogHeadings !== undefined && (!Array.isArray(e.dialogHeadings) || e.dialogHeadings.length > 20
          || e.dialogHeadings.some(h => typeof h !== 'string' || !h.trim() || h.length > 300)))
        || e.purpose !== 'non_document_ui' || typeof e.reviewNote !== 'string' || e.reviewNote.trim().length < 20 || e.reviewNote.length > 1000))) {
    throw new Error('invalid_reviewed_exclusion');
  }
  const completenessInventory = c.completenessInventory === undefined ? undefined : parseCoverageInventory(c.completenessInventory);
  if (completenessInventory && (completenessInventory.scope.sourceUrl !== c.sourceUrl || completenessInventory.scope.language !== c.language)) throw new Error('completeness_contract_scope_mismatch');
  const aliases = c.reviewedSelfLinkAliases;
  if (aliases !== undefined) {
    if (completenessInventory?.schemaVersion !== 2 || !Array.isArray(aliases) || !aliases.length || aliases.length > 30) {
      throw new Error('invalid_reviewed_self_link_alias');
    }
    const referenceLinks = new Set(completenessInventory.links?.filter(link => link.purpose === 'reference').map(link => link.url));
    const publisherReference = completenessInventory.reference.method === 'manual_reference'
      ? URL.parse(completenessInventory.reference.url) : null;
    const sourceHrefs = new Set<string>();
    for (const alias of aliases) {
      if (!alias || typeof alias.sourceHref !== 'string' || alias.sourceHref.length > 2048
        || typeof alias.inventoryHref !== 'string' || alias.inventoryHref.length > 2048
        || typeof alias.evidenceSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(alias.evidenceSha256)
        || sourceHrefs.has(alias.sourceHref) || referenceLinks.has(alias.sourceHref) || !referenceLinks.has(alias.inventoryHref)) {
        throw new Error('invalid_reviewed_self_link_alias');
      }
      const from = URL.parse(alias.sourceHref);
      const to = URL.parse(alias.inventoryHref);
      if (!from || !to || from.href !== alias.sourceHref || to.href !== alias.inventoryHref
        || from.origin !== url.origin || to.origin !== url.origin || from.pathname !== to.pathname
        || (to.pathname !== url.pathname && !(publisherReference?.origin === url.origin
          && !publisherReference.username && !publisherReference.password
          && publisherReference.pathname === to.pathname && publisherReference.search === to.search))
        || from.hash !== to.hash || from.username || from.password || to.username || to.password
        || from.search || to.searchParams.size !== 1 || ![...to.searchParams.values()][0]) {
        throw new Error('invalid_reviewed_self_link_alias');
      }
      sourceHrefs.add(alias.sourceHref);
    }
  }
  const scoped = c.reviewedDocumentScope;
  const header = c.reviewedHeaderMetadata;
  const validHeader = (item: ReviewedHeaderMetadata) => !!item && typeof item === 'object'
    && (item.kind === undefined || item.kind === 'authored_header')
    && typeof item.selector === 'string' && !!item.selector.trim() && item.selector.length <= 300 && !/[,():]/.test(item.selector)
    && typeof item.htmlSha256 === 'string' && /^[a-f0-9]{64}$/.test(item.htmlSha256)
    && typeof item.reviewNote === 'string' && item.reviewNote.trim().length >= 20 && item.reviewNote.length <= 1000;
  if (header !== undefined && (completenessInventory?.schemaVersion !== 2 || (Array.isArray(header)
    ? !header.length || header.length > 24 || [...header].some(item => !validHeader(item) || item.kind !== 'authored_header')
      || new Set(header.map(item => item.selector)).size !== header.length
    : !validHeader(header)))) throw new Error('invalid_reviewed_header_metadata');
  const cloneHeader = ({ selector, htmlSha256, reviewNote, kind }: ReviewedHeaderMetadata) =>
    ({ selector, htmlSha256, reviewNote, ...(kind ? { kind } : {}) });
  if (scoped !== undefined) {
    const isSelector = (input: unknown) => typeof input === 'string' && input.trim() === input
      && input.length > 0 && input.length <= 300 && !/[,():]/.test(input);
    if (!scoped || typeof scoped !== 'object' || url.hash || completenessInventory?.schemaVersion !== 2
      || !isSelector(scoped.selector) || typeof scoped.reviewNote !== 'string' || scoped.reviewNote.trim().length < 20 || scoped.reviewNote.length > 1000
      || !Array.isArray(scoped.outsideUi) || scoped.outsideUi.length > 20
      || scoped.outsideUi.some(node => !node || !isSelector(node.selector) || !/^[a-f0-9]{64}$/.test(node.htmlSha256))
      || new Set(scoped.outsideUi.map(node => node.selector)).size !== scoped.outsideUi.length) throw new Error('invalid_reviewed_document_scope');
  }

  return { schemaVersion: 1, sourceUrl: c.sourceUrl,
    ...(completenessInventory ? { completenessInventory } : {}), titleAliases: [...c.titleAliases],
    requiredHeadings: [...c.requiredHeadings], terminalText: c.terminalText, language: c.language,
    minimumChars: c.minimumChars, maximumChars: c.maximumChars,
    ...(c.reviewedExclusions?.length ? { reviewedExclusions: c.reviewedExclusions.map(e => ({ selector: e.selector, htmlSha256: e.htmlSha256, purpose: e.purpose, reviewNote: e.reviewNote, ...(e.dialogHeadings ? { dialogHeadings: [...e.dialogHeadings] } : {}) })) } : {}),
    ...(scoped ? { reviewedDocumentScope: { selector: scoped.selector, reviewNote: scoped.reviewNote,
      outsideUi: scoped.outsideUi.map(node => ({ selector: node.selector, htmlSha256: node.htmlSha256 })) } } : {}),
    ...(header ? { reviewedHeaderMetadata: Array.isArray(header) ? header.map(cloneHeader) : cloneHeader(header) } : {}),
    ...(aliases ? { reviewedSelfLinkAliases: aliases.map(({ sourceHref, inventoryHref, evidenceSha256 }) =>
      ({ sourceHref, inventoryHref, evidenceSha256 })) } : {}),
    preferredTransport: c.preferredTransport, reviewedAt: c.reviewedAt, reviewNote: c.reviewNote };
}

export function assessDocument(document: StructuredDocument, contract: SourceContract | null, sourceUrl: string,
  languageHint?: string, evidence?: CoverageEvidence): { eligible: boolean; reasons: string[]; identity: string; completeness: string; coverage: CoverageReceipt } {
  const coverage = assessCoverage(document, contract?.completenessInventory, sourceUrl, languageHint, evidence);
  if (!contract) return { eligible: false, reasons: ['source_contract_missing'], identity: 'unknown', completeness: 'unknown', coverage };
  const reasons: string[] = [];
  if (contract.sourceUrl !== sourceUrl) reasons.push('source_contract_mismatch');
  const headings = document.blocks.filter(b => b.kind === 'heading').map(b => normalized(b.text.replace(/^#+\s*/, '')));
  const titleMatches = contract.titleAliases.some(alias => headings.slice(0, 10).includes(normalized(alias)));
  if (!titleMatches) reasons.push('document_identity_unverified');
  if (!contract.requiredHeadings.every(h => headings.includes(normalized(h)))) reasons.push('required_sections_missing');
  // A required terminal is checked near the end, not anywhere in the document.
  if (!normalized(document.text.slice(-Math.max(2000, contract.terminalText.length * 3))).includes(normalized(contract.terminalText))) {
    reasons.push('document_terminal_missing');
  }
  if (document.text.length < contract.minimumChars || document.text.length > contract.maximumChars) reasons.push('document_length_outside_contract');
  if (!languageHint || languageHint.toLowerCase().split(/[-_]/)[0] !== contract.language) reasons.push('document_language_unverified');
  if (coverage.state === 'mismatch') reasons.push(...coverage.reasons);
  return { eligible: reasons.length === 0, reasons, identity: titleMatches ? 'matched' : 'unknown', coverage,
    completeness: reasons.some(r => /missing|length/.test(r)) ? 'partial' : reasons.length ? 'unknown' : coverage.state === 'matched_reviewed_reference' ? 'matched_reviewed_reference' : 'unknown' };
}

export interface ClauseDelta { id: string; side: 'old' | 'new'; block: DocumentBlock }
export interface ClauseComparison { kind: 'unchanged' | 'formatting' | 'changed'; deltas: ClauseDelta[] }
export function compareDocuments(oldDoc: StructuredDocument, newDoc: StructuredDocument): ClauseComparison {
  if (oldDoc.hash === newDoc.hash) return { kind: 'unchanged', deltas: [] };
  const content = (b: DocumentBlock) => b.text.replace(/^#{1,6}\s+/, '');
  const parts = diffArrays(oldDoc.blocks.map(content), newDoc.blocks.map(content), { maxEditLength: 2000 });
  if (!parts) throw new Error('comparison_budget_exceeded');
  const deltas: ClauseDelta[] = [];
  let oldIndex = 0, newIndex = 0;
  for (const part of parts) {
    if (part.removed) {
      for (const b of oldDoc.blocks.slice(oldIndex, oldIndex + part.value.length)) deltas.push({ id: `old:${b.id}`, side: 'old', block: b });
      oldIndex += part.value.length;
    } else if (part.added) {
      for (const b of newDoc.blocks.slice(newIndex, newIndex + part.value.length)) deltas.push({ id: `new:${b.id}`, side: 'new', block: b });
      newIndex += part.value.length;
    } else { oldIndex += part.value.length; newIndex += part.value.length; }
  }
  return { kind: deltas.length ? 'changed' : 'formatting', deltas };
}
