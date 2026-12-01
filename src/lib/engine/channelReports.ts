import { classifyLedgerClaim, reportOntology, scanEvidenceOntology, type MissingCapture } from './ontologyReport';
import { db } from '../db';
import { readArtifact, type TaskInput } from './store';
import type { CaptureBody, Observation } from './acquisition';
import type { ChannelMetadata } from '../scanChannels';
import type { compareCapturedExtraction } from './comparison';

export async function recentChannelRuns() {
  const runs = await db.engineRun.findMany({ where: { channelMetadataJson: { not: null } }, orderBy: { createdAt: 'desc' }, take: 10 });
  return runs.map(run => ({ id: run.id, channel: (JSON.parse(run.channelMetadataJson!) as ChannelMetadata).channel,
    status: run.status, selected: run.selected, createdAt: run.createdAt, completedAt: run.completedAt }));
}

async function reportArtifact<T>(id?: string | null): Promise<{ body: T } | { status: MissingCapture }> {
  if (!id) return { status: 'not_captured' } as const;
  try {
    return { body: await readArtifact<T>(id) };
  } catch (error) {
    if (error instanceof Error && error.message === 'artifact_missing') return { status: 'artifact_missing' } as const;
    if (error instanceof SyntaxError || (error instanceof Error && error.message === 'artifact_integrity_failure')) {
      return { status: 'artifact_integrity_failure' } as const;
    }
    throw error;
  }
}

/** Private, bounded report. No live re-extraction: comparisons were frozen by the worker. */
export async function channelRunReport(id: string) {
  // Keep the claim counts and task outcomes on the same database snapshot
  // when an operator opens a report while its worker is still committing.
  const snapshot = await db.$transaction(async tx => {
    const run = await tx.engineRun.findUnique({ where: { id }, include: { tasks: { orderBy: { createdAt: 'asc' } } } });
    if (!run?.channelMetadataJson) return null;
    const claimGroups = await tx.engineClaim.groupBy({
      by: ['category', 'operation', 'interpretationStatus', 'verifierVerdict'],
      where: { taskId: { in: run.tasks.filter(task => task.kind === 'policy').map(task => task.id) } },
      orderBy: [{ category: 'asc' }, { operation: 'asc' }, { interpretationStatus: 'asc' }, { verifierVerdict: 'asc' }],
      _count: { _all: true },
    });
    return { run, claimGroups, channelMetadataJson: run.channelMetadataJson };
  }, { isolationLevel: 'Serializable' });
  if (!snapshot) return null;
  const { run, claimGroups } = snapshot;
  const metadata = JSON.parse(snapshot.channelMetadataJson) as ChannelMetadata;
  const fetches = new Map(run.tasks.filter(task => task.kind === 'fetch').map(task => [task.id, task]));
  const captureChecks = new Map<string, ReturnType<typeof scanEvidenceOntology>>();
  const rows = [];
  for (const task of run.tasks.filter(task => task.kind === 'policy')) {
    const input = JSON.parse(task.inputJson) as TaskInput;
    const fetch = fetches.get(task.dependencyId || '');
    const observation = fetch?.resultJson ? JSON.parse(fetch.resultJson) as Observation & { comparisonArtifactId?: string } : null;
    const comparison = observation?.comparisonArtifactId
      ? await readArtifact<ReturnType<typeof compareCapturedExtraction>>(observation.comparisonArtifactId) : null;
    const checkpoint = task.checkpointJson ? JSON.parse(task.checkpointJson) : null;
    const result = task.resultJson ? JSON.parse(task.resultJson) : null;
    const comparisonState = metadata.channel !== 'compare' ? 'not_requested'
      : comparison ? (comparison.identicalText ? 'identical_unqualified' : 'different')
        : fetch && ['queued', 'blocked', 'running'].includes(fetch.status) ? 'pending' : 'unavailable';
    const checkKey = JSON.stringify([task.status, input.sourceUrl, input.contractHash, input.contract, observation?.artifactId]);
    let ontology = captureChecks.get(checkKey);
    if (!ontology) {
      const capture = await reportArtifact<CaptureBody>(observation?.artifactId);
      const entity = 'body' in capture && capture.body.entity ? await reportArtifact<string>(capture.body.entity.artifactId) : null;
      ontology = scanEvidenceOntology(task.status, input, 'body' in capture
        ? { body: capture.body, bytesBase64: entity && 'body' in entity ? entity.body : undefined } : capture);
      captureChecks.set(checkKey, ontology);
    }
    rows.push({ taskId: task.id, policyId: task.policyId, sourceUrl: input.sourceUrl, baselineHash: task.expectedBaselineHash,
      scopeHash: input.scopeHash, contractHash: input.contractHash, profileHash: input.profileHash,
      status: task.status, stage: task.stage, outcome: result?.outcome || null,
      reasons: result?.reasons || observation?.reasons || [], error: task.lastError || fetch?.lastError || null,
      acquisition: observation ? { observedAt: observation.observedAt, httpStatus: observation.httpStatus,
        finalUrl: observation.finalUrl, source: observation.source, eligible: observation.eligible,
        artifactId: observation.artifactId } : null,
      ontology,
      comparisonState, comparisonArtifactId: observation?.comparisonArtifactId || null, comparison,
      analysisReceipt: checkpoint?.analysis?.receipt || null, verifierReceipt: checkpoint?.verification?.receipt || null });
  }
  return { schema: 'pw-channel-report-1', runId: run.id, requestKey: run.requestKey,
    metadata, ontology: { ...reportOntology, claimGroups: claimGroups.map(({ _count, ...values }) => ({
      ...values, concepts: classifyLedgerClaim(values), count: _count._all,
    })) },
    comparisonCounts: { policyRows: rows.length, compared: rows.filter(row => row.comparison).length,
      identicalUnqualified: rows.filter(row => row.comparisonState === 'identical_unqualified').length,
      different: rows.filter(row => row.comparisonState === 'different').length,
      pending: rows.filter(row => row.comparisonState === 'pending').length,
      unavailable: rows.filter(row => row.comparisonState === 'unavailable').length,
      notRequested: rows.filter(row => row.comparisonState === 'not_requested').length },
    status: run.status, selected: run.selected, createdAt: run.createdAt, completedAt: run.completedAt,
    elapsedMs: run.completedAt ? run.completedAt.getTime() - run.createdAt.getTime() : null,
    mode: run.mode, notifications: run.notificationMode, rows,
    boundary: metadata.channel === 'engine6' ? (metadata.executionMode === 'publish' ? 'Official changes and new baselines require complete evidence and administrator approval. Check individual outcomes and review holds. Notifications are silent.' : 'Observation only. Check individual policy outcomes and review holds. Public baselines and notifications are disabled.') : 'Private experimental run. Completion does not imply source completeness. Comparison covers extraction of the same decoded capture, not both end-to-end scanners or AI models. No automatic fallback to the stable scanner.' };
}
