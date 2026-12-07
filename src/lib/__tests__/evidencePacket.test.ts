import { describe, expect, it } from 'vitest';
import { buildEvidencePacket, EVIDENCE_PACKET_BOUNDARY } from '@/lib/evidencePacket';
import { buildGovernanceMappings, GOVERNANCE_MAPPING_BOUNDARY } from '@/lib/governanceFrameworks';
import { anchorRiskReasonEvidence } from '@/lib/riskReasonEvidence';
import { pressKitSchemas } from '@/lib/pressKitSchemas';

import { makeInput } from './fixtures/evidencePacketInput';

describe('evidence packets', () => {
  it('accepts only exact source passages and rejects unmatched model quotes', () => {
    const reasons = anchorRiskReasonEvidence(
      JSON.parse(makeInput().change.riskReasonsJson),
      { oldText: makeInput().change.oldSnapshot.text, newText: makeInput().change.newSnapshot.text },
    );
    expect(reasons[0]).toMatchObject({ anchorStatus: 'verified', evidenceSide: 'new' });
    expect(reasons[0].evidenceQuote).toBe('We retain prompts for 180 days.');
    expect(reasons[1]).toMatchObject({ anchorStatus: 'rejected', evidenceQuote: null, evidenceSide: null });
  });

  it('builds deterministic change-bound source, score, governance and report evidence', () => {
    const first = buildEvidencePacket(makeInput());
    const second = buildEvidencePacket(makeInput());

    expect(first.changeId).toBe('11111111-1111-4111-8111-111111111111');
    expect(first.publicationGate).toBe('published');
    expect(first.policy.sourceUrl).toBe('https://example.com/privacy');
    expect(first.snapshots.current.sha256).toBe('b'.repeat(64));
    expect(first.assessment.scoreDelta).toBe(3);
    expect(first.assessment.direction).toBe('higher');
    expect(first.governance.mappings.every((mapping) => mapping.status === 'mapped')).toBe(true);
    expect(first.humanReviewQuestions).toHaveLength(4);
    expect(first.contentDigest).toBe(second.contentDigest);
    expect(first.boundary).toBe(EVIDENCE_PACKET_BOUNDARY);
    expect(first.schema).toBe(pressKitSchemas['evidence-packet'].$id);
  });

  it('maps review relevance without producing compliance verdicts', () => {
    const mappings = buildGovernanceMappings({ kpiAutomatedDecision: 'Partial' });
    expect(mappings.some((mapping) => mapping.status === 'mapped')).toBe(true);
    expect(mappings.some((mapping) => mapping.status === 'not-assessed')).toBe(true);
    const serialized = JSON.stringify({ mappings, boundary: GOVERNANCE_MAPPING_BOUNDARY }).toLowerCase();
    expect(serialized).not.toContain('compliant');
    expect(serialized).not.toContain('non-compliant');
    expect(GOVERNANCE_MAPPING_BOUNDARY).toContain('not legal interpretations');
  });

  it('withholds packets that do not satisfy the public evidence gate', () => {
    const input = makeInput();
    input.change.newSnapshot.publicEvidence = false;
    expect(buildEvidencePacket(input).publicationGate).toBe('withheld');
  });
});
