import type { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { verifyDocumentEvidenceActivation } from '../documentEvidenceReconciliation';

function activationClient(options: { canonicalBaselines?: number } = {}) {
  const canonicalBaselines = options.canonicalBaselines ?? 2;
  const count = (value: number) => vi.fn().mockResolvedValue(value);
  return {
    company: { count: count(2) },
    policy: { count: count(4) },
    policySnapshot: {
      count: vi.fn().mockImplementation((args?: unknown) => Promise.resolve(args ? 2 : 5)),
    },
    policyChange: { count: count(3) },
    entity: { count: count(2) },
    document: { count: count(4) },
    version: { count: count(5) },
    change: {
      count: vi.fn().mockImplementation((args?: { where?: { kind?: string } }) => {
        if (!args) return Promise.resolve(5);
        if (args.where?.kind === 'baseline') return Promise.resolve(canonicalBaselines);
        return Promise.resolve(3);
      }),
    },
    provision: { count: count(18) },
  };
}

describe('document evidence activation gate', () => {
  it('accepts a complete aggregate bridge without loading graph records or policy text', async () => {
    const client = activationClient();
    const report = await verifyDocumentEvidenceActivation(client as unknown as Prisma.TransactionClient);

    expect(report).toMatchObject({
      mode: 'aggregate-bridge-check',
      status: 'reconciled',
      legacy: { companies: 2, policies: 4, snapshots: 5, changes: 3 },
      expected: { entities: 2, documents: 4, versions: 5, changes: 5, provisions: 18 },
      errorCount: 0,
      warningCount: 0,
    });
    expect(JSON.stringify(client)).not.toContain('findMany');
  });

  it('blocks one missing baseline bridge with one bounded aggregate issue', async () => {
    const report = await verifyDocumentEvidenceActivation(
      activationClient({ canonicalBaselines: 1 }) as unknown as Prisma.TransactionClient,
    );

    expect(report.status).toBe('blocked');
    expect(report.errorCount).toBe(1);
    expect(report.issues).toEqual([
      expect.objectContaining({
        code: 'canonical_bridge_count_mismatch',
        detail: 'Expected 2 bridged baseline_change records, found 1.',
      }),
    ]);
  });
});

it('locates corrupt projections and missing bridges in a previously reconciled SQLite graph', async () => {
  const { createCatalogFixture } = await import('./fixtures/migratedCatalog');
  const { reconcileDocumentEvidence } = await import('../documentEvidenceReconciliation');
  const { sha256Text, syncCanonicalPolicyGraph } = await import('../documentEvidenceSync');
  const fixture = createCatalogFixture();
  const db = fixture.client;
  const inspect = () => db.$transaction(tx => reconcileDocumentEvidence(tx));
  try {
    const company = await db.company.create({ data: { name: 'Graph fixture', slug: 'graph-fixture', website: 'https://graph.example', industry: 'Technology' } });
    const text = 'Published baseline';
    const revised = 'Published revised policy';
    const policy = await db.policy.create({ data: { companyId: company.id, name: 'Terms', type: 'terms', jurisdiction: 'EU',
      url: company.website + '/terms', currentText: revised, currentHash: sha256Text(revised) } });
    const snapshot = (version: number, content: string) => db.policySnapshot.create({ data: {
      policyId: policy.id, version, text: content, hash: sha256Text(content), publicEvidence: true } });
    const first = await snapshot(1, text);
    const second = await snapshot(2, revised);
    const change = await db.policyChange.create({ data: { policyId: policy.id, oldSnapshotId: first.id, newSnapshotId: second.id,
      diff: '[]', aiSummaryEn: 'Updated terms', aiSummaryIt: 'Termini aggiornati', overallRisk: 'Low', overallScore: 2,
      remediationsJson: '[]', aiTrainingOptOut: 'Not assessed', aiDataScrapingRestricted: 'Not assessed',
      aiIpLicensing: 'Not assessed', aiPromptRetention: 'Not assessed' } });

    await db.$transaction(tx => syncCanonicalPolicyGraph(tx, policy.id));
    expect(await inspect()).toMatchObject({ status: 'reconciled', errorCount: 0 });
    const detected = await db.change.findUniqueOrThrow({ where: { legacyPolicyChangeId: change.id }, include: { provisions: true } });
    await db.document.update({ where: { legacyPolicyId: policy.id }, data: { title: 'Old metadata' } });
    await db.version.update({ where: { legacySnapshotId: second.id }, data: { publicEvidence: false } });
    await db.change.updateMany({ where: { kind: 'baseline' }, data: { publicEvidence: false } });
    await db.change.update({ where: { id: detected.id }, data: { summary: 'Different analysis' } });
    await db.provision.delete({ where: { id: detected.provisions[0].id } });
    await db.provision.update({ where: { id: detected.provisions[1].id }, data: { rationale: 'Different rationale' } });
    const drift = await inspect();
    expect(drift.status).toBe('blocked');
    expect(drift.issues.map(issue => issue.code)).toEqual(expect.arrayContaining([
      'document_projection_mismatch', 'version_projection_mismatch', 'baseline_change_projection_mismatch', 'change_projection_mismatch',
      'canonical_count_mismatch', 'change_provision_count_mismatch', 'missing_provision', 'provision_projection_mismatch',
    ]));
    expect(drift.issues).toContainEqual(expect.objectContaining({ code: 'change_projection_mismatch', legacyId: change.id, canonicalId: detected.id }));

    await db.change.update({ where: { id: detected.id }, data: { legacyPolicyChangeId: 'stale-change-id' } });
    await db.change.deleteMany({ where: { kind: 'baseline' } });
    await db.version.update({ where: { legacySnapshotId: second.id }, data: { legacySnapshotId: 'stale-snapshot-id' } });
    const broken = await inspect();
    expect(broken.issues.map(issue => issue.code)).toEqual(expect.arrayContaining([
      'missing_baseline_change', 'missing_version', 'missing_change', 'orphan_bridged_change', 'orphan_bridged_version',
    ]));
    await db.document.update({ where: { legacyPolicyId: policy.id }, data: { legacyPolicyId: 'stale-policy-id' } });
    expect((await inspect()).issues.map(issue => issue.code)).toEqual(expect.arrayContaining(['missing_document', 'orphan_bridged_document']));
    await db.entity.update({ where: { legacyCompanyId: company.id }, data: { legacyCompanyId: 'stale-company-id' } });
    expect((await inspect()).issues.map(issue => issue.code)).toEqual(expect.arrayContaining(['missing_entity', 'orphan_bridged_entity']));
  } finally { await fixture.close(); }
});
