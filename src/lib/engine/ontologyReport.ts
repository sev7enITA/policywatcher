import bundle from './ontologyRules.generated.json';
import { publicationCoverageSatisfied } from './coverage';
import type { Observation } from './acquisition';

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

export function scanEvidenceOntology(status: string, contractHash: string | null, observation: Pick<Observation, 'artifactId' | 'eligible' | 'coverage'> | null) {
  const facts = {
    'task-status': status,
    'contract-recorded': isDigest(contractHash),
    'artifact-recorded': isDigest(observation?.artifactId),
    'inventory-matched': observation?.coverage === undefined ? undefined
      : observation.eligible === true && publicationCoverageSatisfied(observation),
  };
  return { facts, checks: evaluateReportRules(facts) };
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
