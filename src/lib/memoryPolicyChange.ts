import { createHash } from 'node:crypto';
import { diffArrays } from 'diff';
import { normalizePresentation } from './changeClassification';

const data = String.raw`(?:chats?|conversazion\w*|conversation\w*|messages?|messagg\w*|prompts?|attachments?|files?|file|allegat\w*|content|contenut\w*|dati|data|memor\w*|histor\w*|cronologi\w*|log\w*|checkpoint\w*|cache|profil\w*|account\w*)`;
const facets = {
  retention: /\b(?:retain\w*|retention|conserv\w*|kept|keep\w*|stored for|archiv\w*|expir\w*)\b/iu,
  deletion: /\b(?:delet\w*|eras\w*|cancell\w*|elimin\w*|rimoss\w*|purge\w*)\b/iu,
  personalization: /\b(?:personali[sz]\w*|tailor\w*|cross-session|remember\w*|ricord\w*)\b/iu,
  training: /\b(?:training|train(?:s|ed)?|fine[- ]?tun\w*|addestr\w*|(?:improv\w*|miglior\w*)\s+(?:(?:our|the|i|il|AI|IA)\s+){0,3}model\w*)\b/iu,
  access: /\b(?:access\w*|acced\w*|share\w*|condivid\w*|review\w*|revisor\w*)\b/iu,
};
const dataPattern = new RegExp(String.raw`\b${data}\b`, 'iu');
const MAX_TEXT = 500_000;
const MAX_FINDINGS = 24;
const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });

export type MemoryFacet = keyof typeof facets;

interface Snapshot {
  policyId?: string;
  version?: number;
  text: string;
  publicEvidence: boolean;
}

export interface MemoryExcerpt {
  start: number;
  end: number;
  text: string;
  side: 'before' | 'after';
  facets: MemoryFacet[];
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

function clauses(text: string) {
  const result = [];
  let lineOffset = 0;
  for (const line of text.split('\n')) {
    for (const { segment, index } of segmenter.segment(line)) {
      const excerpt = segment.trim();
      if (!excerpt) continue;
      const start = lineOffset + index + segment.indexOf(excerpt);
      result.push({ text: excerpt, start, end: start + excerpt.length, normalized: normalizePresentation(excerpt) });
    }
    lineOffset += line.length + 1;
  }
  return result;
}

/** Screening from the source pair. Scope, effective date and actual behavior require separate evidence. */
export function classifyMemoryPolicyChange(oldSnapshot?: Snapshot | null, newSnapshot?: Snapshot | null) {
  const base = { version: '1.0.0', oldHash: null, newHash: null, oldVersion: null, newVersion: null, findings: [] as MemoryExcerpt[] };
  if (!oldSnapshot?.publicEvidence || !newSnapshot?.publicEvidence || !oldSnapshot.policyId
      || oldSnapshot.policyId !== newSnapshot.policyId || !oldSnapshot.text.trim() || !newSnapshot.text.trim()) {
    return { ...base, status: 'not-compared' as const };
  }
  if (Math.max(oldSnapshot.text.length, newSnapshot.text.length) > MAX_TEXT) {
    return { ...base, status: 'comparison-limit' as const };
  }
  const snapshots = {
    ...base,
    oldHash: sha256(oldSnapshot.text), newHash: sha256(newSnapshot.text),
    oldVersion: oldSnapshot.version ?? null, newVersion: newSnapshot.version ?? null,
  };
  if (normalizePresentation(oldSnapshot.text) === normalizePresentation(newSnapshot.text)) {
    return { ...snapshots, status: 'no-match' as const };
  }
  const before = clauses(oldSnapshot.text);
  const after = clauses(newSnapshot.text);
  const oldKeys = before.map(clause => clause.normalized);
  const newKeys = after.map(clause => clause.normalized);
  const parts = diffArrays(oldKeys, newKeys, { maxEditLength: 300 });
  if (!parts) return { ...snapshots, status: 'comparison-limit' as const };

  const oldSet = new Set(oldKeys);
  const newSet = new Set(newKeys);
  const findings = [];
  let oldIndex = 0;
  let newIndex = 0;
  for (const part of parts) {
    const count = part.value.length;
    const side = part.removed ? 'before' : 'after';
    if (part.removed || part.added) {
      const source = part.removed ? before.slice(oldIndex, oldIndex + count) : after.slice(newIndex, newIndex + count);
      const other = part.removed ? newSet : oldSet;
      for (const { text, start, end, normalized } of source) {
        if (other.has(normalized) || !dataPattern.test(text)) continue;
        const matching = (Object.keys(facets) as MemoryFacet[]).filter(facet => facets[facet].test(text));
        if (matching.length) findings.push({ start, end, text, side, facets: matching } satisfies MemoryExcerpt);
        if (findings.length > MAX_FINDINGS) return { ...snapshots, status: 'comparison-limit' as const };
      }
    }
    if (!part.added) oldIndex += count;
    if (!part.removed) newIndex += count;
  }
  return { ...snapshots, status: findings.length ? 'candidate' as const : 'no-match' as const, findings };
}

export type MemoryPolicyChange = ReturnType<typeof classifyMemoryPolicyChange>;

export function memoryPilotEnabled() {
  return process.env.POLICYWATCHER_DEPLOYMENT_TARGET === 'staging' && process.env.POLICYWATCHER_MEMORY_PILOT === 'true';
}
