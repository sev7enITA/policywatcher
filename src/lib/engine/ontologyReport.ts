import { createHash } from 'node:crypto';
import bundle from './ontologyRules.generated.json';
import { publicationCoverageSatisfied } from './coverage';
import { assessCapture, type CaptureBody } from './acquisition';
import { digest } from './document';
import type { TaskInput } from './store';

export type MissingCapture = 'not_captured' | 'artifact_missing' | 'artifact_integrity_failure';

type Facts = Readonly<Record<string, boolean | string | undefined>>;

export const reportOntology = {
  domain: 'policywatcher-engine6',
  application: bundle.delivery.application,
  modelSha256: bundle.modelSha256,
  deliverySha256: bundle.deliverySha256,
  labels: bundle.labels as Record<string, string>,
  evaluation: 'report_time',
  authority: 'advisory',
} as const;

// This consumer accepts only the scalar facts emitted below. Rules and their
// control/evidence links come from OntoGraph's native scoped consumer bundle.
export function evaluateReportRules(facts: Facts) {
  return bundle.delivery.rules.map(rule => {
    const scope = Object.entries(rule.applies);
    const missing = scope.filter(([key]) => facts[key] === undefined).map(([key]) => key);
    if (missing.length) return { rule: rule.id, control: rule.control, decision: 'hold' as const, unmet: missing };
    if (scope.some(([key, value]) => facts[key] !== value)) {
      return { rule: rule.id, control: rule.control, decision: 'out_of_scope' as const, unmet: [] };
    }
    const unmet = Object.entries(rule.requires).filter(([key, value]) => facts[key] !== value).map(([key]) => key);
    return { rule: rule.id, control: rule.control, decision: unmet.length ? 'hold' as const : 'allow' as const, unmet };
  });
}

function isDigest(value: unknown) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

function verifyCaptureEntity(body: CaptureBody, bytesBase64: unknown) {
  const entity = body.entity;
  if (!entity) return { status: 'entity_not_retained' } as const;
  if (bytesBase64 === undefined) return { status: 'entity_artifact_unavailable' } as const;
  if (typeof bytesBase64 !== 'string' || bytesBase64.length > Math.ceil(5_000_000 / 3) * 4) {
    return { status: 'entity_hash_mismatch' } as const;
  }
  const bytes = Buffer.from(bytesBase64, 'base64');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (!bytes.length || bytes.length > 5_000_000 || bytes.toString('base64') !== bytesBase64 || sha256 !== entity.sha256) {
    return { status: 'entity_hash_mismatch' } as const;
  }
  return { status: 'verified', sha256, byteCount: bytes.length } as const;
}

export function scanEvidenceOntology(status: string, input: Pick<TaskInput, 'contractHash' | 'contract' | 'sourceUrl'>,
  capture: { body: CaptureBody; bytesBase64?: unknown } | { status: MissingCapture }) {
  const body = 'body' in capture ? capture.body : null;
  const integrity = 'body' in capture ? verifyCaptureEntity(capture.body, capture.bytesBase64) : capture;
  const contract = input.contract?.sourceUrl === input.sourceUrl && isDigest(input.contractHash)
    && digest(JSON.stringify(input.contract)) === input.contractHash;
  const coverage = body && contract && integrity.status === 'verified' ? assessCapture(body, input.contract, input.sourceUrl) : null;
  const facts = {
    'task-status': status,
    'contract-recorded': contract,
    'artifact-recorded': integrity.status === 'verified',
    'inventory-matched': coverage ? publicationCoverageSatisfied(coverage) : undefined,
  };
  return { facts, checks: evaluateReportRules(facts), integrity, coverage: coverage?.coverage ?? null };
}

type ClaimClassification = { category: string; operation: string; interpretationStatus: string };
const concepts: Readonly<Record<string, { id: string; label: string }>> = bundle.concepts;

export function classifyLedgerClaim(claim: ClaimClassification) {
  return {
    category: concepts[`claim.category.${claim.category}`] ?? null,
    operation: concepts[`claim.operation.${claim.operation}`] ?? null,
    interpretation: concepts[`claim.interpretationStatus.${claim.interpretationStatus}`] ?? null,
  };
}
