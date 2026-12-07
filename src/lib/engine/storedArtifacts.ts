import type { CaptureBody } from './acquisition';
import { digest, ENGINE_SCHEMA, type StructuredDocument } from './document';
import { readArtifact, type Tx } from './store';

type Reader = Pick<Tx, 'engineArtifact'>;
type Fields = Record<string, unknown>;
const fields = (value: unknown): value is Fields => value !== null && typeof value === 'object' && !Array.isArray(value);
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const digestString = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const blockKinds = new Set(['heading', 'paragraph', 'list', 'table']);

/** Verify frozen source spans without re-extracting old documents using today's parser. */
function isStoredDocument(value: unknown): value is StructuredDocument {
  if (!fields(value) || value.schema !== ENGINE_SCHEMA || typeof value.text !== 'string'
    || !value.text.length || value.text.length > 500_000 || value.hash !== digest(value.text)
    || !Array.isArray(value.blocks) || value.blocks.length > 10_000) return false;
  const text = value.text;
  let previousEnd = 0;
  const ids = new Set<string>();
  for (const block of value.blocks) {
    if (!fields(block) || typeof block.id !== 'string' || !block.id.length || ids.has(block.id)
      || typeof block.kind !== 'string' || !blockKinds.has(block.kind) || !strings(block.section)
      || !count(block.start) || !count(block.end) || block.start < previousEnd || block.end <= block.start
      || block.end > text.length || text.slice(previousEnd, block.start).trim() || block.text !== text.slice(block.start, block.end)) return false;
    previousEnd = block.end;
    ids.add(block.id);
  }
  return !text.slice(previousEnd).trim();
}

function isExtraction(value: unknown): boolean {
  if (!fields(value) || !strings(value.retainedDisclosureIds) || !count(value.retainedDocumentHeaders)
    || typeof value.restoredTitleFromDom !== 'boolean') return false;
  if (value.retainedUnstructuredRuns !== undefined && !count(value.retainedUnstructuredRuns)) return false;
  if (value.reviewedExclusionHash !== undefined && !digestString(value.reviewedExclusionHash)) return false;
  const { issues, appliedExclusions } = value;
  if (issues !== undefined && !(Array.isArray(issues) && issues.every(issue => fields(issue)
    && typeof issue.reason === 'string' && (issue.target === null || typeof issue.target === 'string') && count(issue.chars)))) return false;
  return appliedExclusions === undefined || (Array.isArray(appliedExclusions) && appliedExclusions.every(item =>
    fields(item) && typeof item.selector === 'string' && digestString(item.htmlSha256) && typeof item.reviewNote === 'string'));
}

export async function readDocumentArtifact(id: string, reader?: Reader): Promise<StructuredDocument> {
  const value = await readArtifact<unknown>(id, reader);
  if (!isStoredDocument(value)) throw new Error('artifact_document_invalid');
  return value;
}

export async function readCaptureArtifact(id: string, reader?: Reader): Promise<CaptureBody> {
  const value = await readArtifact<unknown>(id, reader);
  if (!fields(value) || typeof value.html !== 'string' || Buffer.byteLength(value.html) > 5_000_000 || !isStoredDocument(value.document)
    || (value.language !== undefined && typeof value.language !== 'string')
    || (value.extraction !== undefined && !isExtraction(value.extraction))) throw new Error('artifact_capture_invalid');
  return value as unknown as CaptureBody;
}
