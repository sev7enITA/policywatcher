import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { digest } from '../adaptiveAcquisition/evidence';
import bundle from '../engine/ontologyRules.generated.json';
import model from '../../../research/ontograph/engine-report.json';
import { classifyLedgerClaim, evaluateReportRules, scanEvidenceOntology } from '../engine/ontologyReport';

describe('OntoGraph report consumer', () => {
  it('pins the model and scoped delivery by the native canonical digests', () => {
    expect(digest(model)).toBe(bundle.modelSha256);
    expect(digest(bundle.delivery)).toBe(bundle.deliverySha256);
  });

  it.each(model.probes)('matches the native candidate probe $id', probe => {
    expect(evaluateReportRules(probe.facts).find(check => check.rule === probe.rule)?.decision).toBe(probe.expected);
  });

  it('reconciles the 500 historical source-contract holds using only recorded facts', () => {
    const receipt = JSON.parse(readFileSync('docs/reports/engine-v6-cutover-2026-11-30/final-500-scopes.json', 'utf8'));
    const rows = Object.values<{status: string; reasons: string[]; artifact: boolean}>(receipt.perPolicy);
    expect(rows).toHaveLength(500);
    expect(receipt.counts.EngineSourceContract).toBe(0);
    for (const row of rows) {
      expect(row.reasons).toContain('source_contract_missing');
      expect(row.artifact).toBe(false);
      expect(evaluateReportRules({ 'task-status': row.status, 'contract-recorded': false, 'artifact-recorded': row.artifact })
        .map(check => check.decision)).toEqual(['hold', 'hold']);
    }
  });

  it('keeps effective and last-update dates distinct and leaves unknown ledger values unmapped', () => {
    const classify = (category: string) => classifyLedgerClaim({ category, operation: 'modified', interpretationStatus: 'inferred' });
    expect(classify('effective_date').category?.id).not.toBe(classify('last_updated_date').category?.id);
    expect(classify('effective_date').category?.label).toBe('Effective date');
    expect(classify('last_updated_date').category?.label).toBe('Last-update date');
    expect(classify('legacy').category).toBeNull();
  });

  it('requires verified bytes even for a completed task', () => {
    const result = scanEvidenceOntology('completed', { sourceUrl: 'https://example.org/', contractHash: 'a'.repeat(64), contract: null }, { status: 'artifact_missing' });
    expect(result.integrity.status).toBe('artifact_missing');
    expect(result.checks.map(check => check.decision)).toEqual(['hold', 'hold']);
    expect(result.facts['inventory-matched']).toBeUndefined();
  });
});
