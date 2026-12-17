import { describe, expect, it, vi } from 'vitest';
import { classifyMemoryPolicyChange, memoryPilotEnabled } from '../memoryPolicyChange';
import { memoryPolicyPilot } from '../memoryPolicyPilot';

const snapshot = (text: string) => ({ policyId: 'fixture', text, publicEvidence: true });

describe('memory policy diff', () => {
  it('anchors numeric retention edits to exact source offsets', () => {
    const { signal } = memoryPolicyPilot();
    expect(signal.comparison.status).toBe('candidate');
    expect(signal.comparison.findings.map(finding => finding.facets)).toEqual([['retention'], ['retention']]);
    for (const finding of signal.comparison.findings) {
      expect(signal.sources[finding.side].text.slice(finding.start, finding.end)).toBe(finding.text);
    }
    expect(signal.comparison.findings.map(finding => finding.text)).toEqual([
      'Archived assistant conversations are retained for 30 days.',
      'Archived assistant conversations are retained for 90 days.',
    ]);
  });

  it('ignores a retention mention next to an unrelated change on the same line', () => {
    const retention = 'Conversation history is retained for 18 months.';
    expect(classifyMemoryPolicyChange(snapshot(`${retention} Credits cost 2 euros.`),
      snapshot(`${retention} Credits cost 3 euros.`)).status).toBe('no-match');
  });

  it('recognizes the five facets on changed clauses', () => {
    const after = 'We retain chat data. We delete your prompts. We personalize using chat history. We use files for training. Reviewers can access chats.';
    const result = classifyMemoryPolicyChange(snapshot('Our service is online.'), snapshot(after));
    expect(new Set(result.findings.flatMap(clause => clause.facets))).toEqual(new Set(['retention', 'deletion', 'personalization', 'training', 'access']));
  });

  it('ignores unchanged clauses that only moved and reports insufficient evidence separately', () => {
    const old = snapshot('We retain chat data. The service is available.');
    const current = snapshot('The service is available. We retain chat data.');
    expect(classifyMemoryPolicyChange(old, current).status).toBe('no-match');
    expect(classifyMemoryPolicyChange(old, { ...current, policyId: 'another' }).status).toBe('not-compared');
    expect(classifyMemoryPolicyChange(old, { ...current, publicEvidence: false }).status).toBe('not-compared');
    expect(classifyMemoryPolicyChange(old, snapshot('x'.repeat(500_001))).status).toBe('comparison-limit');
  });

  it('requires both the staging target and explicit opt-in', () => {
    try {
      vi.stubEnv('POLICYWATCHER_DEPLOYMENT_TARGET', 'production');
      vi.stubEnv('POLICYWATCHER_MEMORY_PILOT', 'true');
      expect(memoryPilotEnabled()).toBe(false);
      vi.stubEnv('POLICYWATCHER_DEPLOYMENT_TARGET', 'staging');
      expect(memoryPilotEnabled()).toBe(true);
      vi.stubEnv('POLICYWATCHER_MEMORY_PILOT', '');
      expect(memoryPilotEnabled()).toBe(false);
    } finally { vi.unstubAllEnvs(); }
  });
});
