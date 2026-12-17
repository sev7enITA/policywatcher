import { diffLines } from 'diff';
import { classifyMemoryPolicyChange } from './memoryPolicyChange';

const policyId = 'synthetic-assistant-memory';
const heading = 'Assistant Workspace Pro in the EEA.\n';
const version = (number: number, days: number) => ({
  policyId, version: number, publicEvidence: true,
  text: heading + `Archived assistant conversations are retained for ${days} days.\n`,
});

export function memoryPolicyPilot() {
  const before = version(1, 30);
  const after = version(2, 90);
  return {
    diff: JSON.stringify(diffLines(before.text, after.text)),
    signal: {
      format: 'policywatcher.memory-change/1',
      environment: 'synthetic-staging',
      authority: 'non-authoritative-monitoring-signal',
      policyId,
      scope: { product: 'assistant-workspace', plan: 'pro', region: 'EEA' },
      effectiveAt: '2027-01-01T00:00:00Z',
      observedAt: '2026-12-17T00:00:00Z',
      retroactivity: 'unknown',
      sources: { before, after },
      comparison: classifyMemoryPolicyChange(before, after),
    },
  };
}
