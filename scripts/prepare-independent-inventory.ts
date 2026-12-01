/** Offline draft authoring from separately retained reference files. No network or approval. */
import { openSync, fstatSync, readSync, closeSync, writeFileSync, constants } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { digest, parseSourceContract, structureDocument, type SourceContract } from '../src/lib/engine/document';
import { createHash } from 'node:crypto';
import { coverageInventoryDigest, coverageScopeId, observedCoverageSequenceDigest, observedCoverageUnits,
  type ReviewedCoverageInventory, type ExpectedAttachment } from '../src/lib/engine/coverage';

const args = process.argv.slice(2);
function argument(name: string) {
  const index = args.indexOf(name);
  if (index < 0 || !args[index + 1]) throw new Error(`Missing ${name}`);
  return resolve(args[index + 1]);
}
const specPath = argument('--spec'), destination = argument('--out');
function boundedFile(file: string, limit: number): Buffer {
  const descriptor = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const before = fstatSync(descriptor, { bigint: true });
    if (!before.isFile() || before.size > BigInt(limit)) throw new Error('reference_file_budget_or_type');
    const bytes = Buffer.alloc(limit + 1); let used = 0;
    while (used < bytes.length) {
      const received = readSync(descriptor, bytes, used, bytes.length - used, null);
      if (!received) break; used += received;
    }
    const after = fstatSync(descriptor, { bigint: true });
    if (used > limit || BigInt(used) !== before.size || after.size !== before.size
      || after.mtimeNs !== before.mtimeNs || after.ctimeNs !== before.ctimeNs
      || after.ino !== before.ino || after.dev !== before.dev) throw new Error('reference_file_changed_during_read');
    return bytes.subarray(0, used);
  } finally { closeSync(descriptor); }
}
const spec = JSON.parse(boundedFile(specPath, 512 * 1024).toString('utf8')) as {
  contract: SourceContract;
  referenceFile: string;
  reference: ReviewedCoverageInventory['reference'];
  independence: NonNullable<ReviewedCoverageInventory['independence']>;
  links: NonNullable<ReviewedCoverageInventory['links']>;
  attachments: Array<{ id: string; url: string; mediaType: ExpectedAttachment['mediaType']; rawFile: string;
    referenceTextFile: string; linkOccurrences: number; reviewedFetchUrl?: string;
    reviewedPdfStructure?: ExpectedAttachment['reviewedPdfStructure']; reference: ReviewedCoverageInventory['reference'] }>;
};
if (!spec || !Array.isArray(spec.attachments) || spec.attachments.length > 4 || spec.contract.completenessInventory !== undefined) throw new Error('invalid_reference_spec');
const base = dirname(specPath);
function retained(path: string, limit: number) {
  const file = resolve(base, path);
  if (file === destination) throw new Error('reference_file_output_overlap');
  return boundedFile(file, limit);
}
function inventory(referenceText: string, sourceUrl: string, reference: ReviewedCoverageInventory['reference'], version: string): ReviewedCoverageInventory {
  const scope = { sourceUrl, language: spec.contract.language, referenceVersion: version };
  const doc = structureDocument(referenceText);
  const body = { schemaVersion: 1 as const, scope, scopeId: coverageScopeId(scope), reference,
    units: observedCoverageUnits(doc), sequenceSha256: observedCoverageSequenceDigest(doc) };
  return { ...body, inventorySha256: coverageInventoryDigest(body) };
}
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const main = retained(spec.referenceFile, 500_000);
if (spec.reference.sha256 !== sha(main)) throw new Error('main_reference_artifact_digest_mismatch');
const version = spec.reference.sha256;
const mainInventory = inventory(main.toString('utf8'), spec.contract.sourceUrl, spec.reference, version);
const attachments = spec.attachments.map(attachment => {
  const bytes = retained(attachment.rawFile, 1_000_000);
  const text = retained(attachment.referenceTextFile, 500_000);
  if (attachment.reference.sha256 !== sha(bytes)) throw new Error('attachment_reference_artifact_digest_mismatch');
  if (attachment.mediaType === 'application/pdf' && bytes.subarray(0, 5).toString('ascii') !== '%PDF-') throw new Error('reference_pdf_signature_missing');
  return { id: attachment.id, url: attachment.url, mediaType: attachment.mediaType, linkOccurrences: attachment.linkOccurrences,
    bytesSha256: sha(bytes), coverage: inventory(text.toString('utf8'), attachment.url, attachment.reference, sha(bytes)),
    ...(attachment.reviewedFetchUrl !== undefined ? { reviewedFetchUrl: attachment.reviewedFetchUrl } : {}),
    ...(attachment.reviewedPdfStructure !== undefined ? { reviewedPdfStructure: attachment.reviewedPdfStructure } : {}) };
});
const { inventorySha256: ignored, ...body } = mainInventory; void ignored;
const detailed = { ...body, schemaVersion: 2 as const, independence: spec.independence, links: spec.links,
  elements: body.units.map((unit, index) => ({ ...unit, section: [...unit.section], id: `reference-element-${index + 1}`,
    elementKind: unit.kind === 'heading' ? 'section' as const : unit.kind === 'table' ? 'table_row' as const : 'clause' as const })), attachments };
const reviewed = { ...detailed, inventorySha256: coverageInventoryDigest(detailed) };
const contract = parseSourceContract({ ...spec.contract, completenessInventory: reviewed });
if (Buffer.byteLength(JSON.stringify({ action: 'contract', contract }), 'utf8') > 512 * 1024) throw new Error('source_contract_request_budget_exceeded');
const result = { state: 'draft_requires_human_review', automaticApproval: false, originVerified: false,
  sourceCompletenessQualified: false, referenceTextSha256: digest(main.toString('utf8')),
  notice: 'Review actual retained reference files, segmentation and attachment scope independently before saving this contract in the administrator interface. This tool does not prove independent acquisition or authenticate the publisher.', contract };
writeFileSync(destination, JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
process.stdout.write(JSON.stringify({ state: result.state, elements: reviewed.elements.length, attachments: attachments.length, inventorySha256: reviewed.inventorySha256 }) + '\n');
