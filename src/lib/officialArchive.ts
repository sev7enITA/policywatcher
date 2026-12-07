import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { syncCanonicalEntityForCompany } from './documentEvidenceSync';
import { buildDocumentPublicId, buildVersionPublicId, buildChangePublicId } from './publicEvidenceIds';

export const OFFICIAL_ARCHIVE_KIND = 'official_archive_comparison';
export interface OfficialCapture {
  sourceUrl: string; text: string; hash: string; capturedAt: string;
  effectiveAt?: string | null; label: string; httpStatus: number; binaryHash?: string;
}
export interface OfficialComparison {
  companySlug: string; title: string; documentType: string; jurisdiction: string;
  archiveIndexUrl: string; older: OfficialCapture; newer: OfficialCapture;
}
const comparisonKeys = new Set(['companySlug', 'title', 'documentType', 'jurisdiction', 'archiveIndexUrl', 'older', 'newer']);
const captureKeys = new Set(['sourceUrl', 'text', 'hash', 'capturedAt', 'effectiveAt', 'label', 'httpStatus', 'binaryHash']);

function hasOnlyKeys(value: unknown, keys: Set<string>): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.keys(value).every(key => keys.has(key));
}

function requiredText(value: unknown, maximum: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maximum;
}

function checkPublicUrl(value: unknown) {
  if (!requiredText(value, 2048)) throw new Error('Invalid public source URL');
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid public source URL');
}

function checkCapture(value: unknown, now: Date): asserts value is OfficialCapture {
  if (!hasOnlyKeys(value, captureKeys)) throw new Error('Invalid capture fields');
  checkPublicUrl(value.sourceUrl);
  if (!requiredText(value.label, 256) || typeof value.text !== 'string'
    || value.text.length < 500 || value.text.length > 1_000_000) throw new Error('Invalid capture text or label');
  if (typeof value.httpStatus !== 'number' || !Number.isInteger(value.httpStatus)
    || value.httpStatus < 200 || value.httpStatus >= 300) throw new Error('Unsuccessful capture');
  if (createHash('sha256').update(value.text).digest('hex') !== value.hash) throw new Error('Capture hash mismatch');
  if (value.binaryHash !== undefined && (typeof value.binaryHash !== 'string' || !/^[0-9a-f]{64}$/i.test(value.binaryHash))) {
    throw new Error('Invalid binary hash');
  }
  if (!requiredText(value.capturedAt, 64) || !Number.isFinite(Date.parse(value.capturedAt))
    || Date.parse(value.capturedAt) > now.getTime()) throw new Error('Invalid observation timestamp');
  if (value.effectiveAt != null && (!requiredText(value.effectiveAt, 64) || !Number.isFinite(Date.parse(value.effectiveAt)))) {
    throw new Error('Invalid effective date');
  }
}

export function validateOfficialComparison(input: unknown, now = new Date()): asserts input is OfficialComparison {
  if (!hasOnlyKeys(input, comparisonKeys)) throw new Error('Invalid comparison fields');
  if (!requiredText(input.companySlug, 160) || !requiredText(input.title, 500)
    || !requiredText(input.documentType, 120) || !requiredText(input.jurisdiction, 120)) throw new Error('Missing document identity');
  checkPublicUrl(input.archiveIndexUrl);
  checkCapture(input.older, now);
  checkCapture(input.newer, now);
  if (input.older.hash === input.newer.hash) throw new Error('Identical versions do not establish a comparison');
}

/** Audited retrospective evidence, separate from monitored current policy/KPI rows. */
export async function importOfficialComparison(tx: Prisma.TransactionClient, input: OfficialComparison) {
  validateOfficialComparison(input);
  const company = await tx.company.findUniqueOrThrow({ where: { slug: input.companySlug } });
  const entity = await syncCanonicalEntityForCompany(tx, company.id);
  const canonicalKey = `official-archive:${input.documentType}:${input.jurisdiction}:${input.title}`;
  const documentPublicId = buildDocumentPublicId(entity.publicId, canonicalKey);
  const document = await tx.document.upsert({ where: { publicId: documentPublicId },
    create: { entityId: entity.id, canonicalKey, publicId: documentPublicId, title: input.title, documentType: input.documentType, jurisdiction: input.jurisdiction, canonicalUrl: input.archiveIndexUrl },
    update: {},
  });
  const versions = [];
  for (const capture of [input.older, input.newer]) {
    const publicId = buildVersionPublicId(document.publicId, capture.hash);
    const existing = await tx.version.findUnique({ where: { publicId } });
    if (existing) { versions.push(existing); continue; }
    const maximum = await tx.version.aggregate({ where: { documentId: document.id }, _max: { sequence: true } });
    versions.push(await tx.version.create({ data: {
      publicId, documentId: document.id, sequence: (maximum._max.sequence || 0) + 1,
      contentHash: capture.hash, sourceUrl: capture.sourceUrl, capturedAt: new Date(capture.capturedAt),
      effectiveAt: capture.effectiveAt ? new Date(capture.effectiveAt) : null,
      contentText: capture.text, publicEvidence: true,
    } }));
  }
  const [older, newer] = versions;
  const publicId = buildChangePublicId(document.publicId, older.publicId, newer.publicId);
  const existing = await tx.change.findUnique({ where: { publicId } });
  if (existing) return { id: existing.publicId, created: false };
  const summary = JSON.stringify({ olderLabel: input.older.label, newerLabel: input.newer.label, archiveIndexUrl: input.archiveIndexUrl });
  const change = await tx.change.create({ data: {
    publicId, documentId: document.id, fromVersionId: older.id, toVersionId: newer.id,
    kind: OFFICIAL_ARCHIVE_KIND, summary, detectedAt: new Date(), publicEvidence: true, publishedAt: new Date(),
  } });
  await tx.adminReviewLog.create({ data: {
    actorRole: 'admin', action: 'official_archive_comparison_imported', targetType: 'Change', targetId: change.id,
    targetLabel: `${company.name} / ${input.title} / ${input.jurisdiction}`,
    note: 'Publisher-hosted versions recovered retrospectively. Capture timestamps record retrieval, not historical monitoring. No KPI, alert or notification created.',
    metadataJson: JSON.stringify({ ...JSON.parse(summary), older: { ...input.older, text: undefined }, newer: { ...input.newer, text: undefined } }),
  } });
  return { id: change.publicId, created: true };
}
