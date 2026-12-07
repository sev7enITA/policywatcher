type CompletedAttempt = { observedAt: string; bodyFile: string; bodyHash: string };
type ReplayRow = { id: string; url: string; completed: CompletedAttempt | null };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function canonicalDate(value: unknown): value is string {
  if (typeof value !== 'string' || value.length !== 24) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

function readCompletedAttempt(value: unknown, sourceId: string): CompletedAttempt | null {
  if (!record(value) || !canonicalDate(value.observedAt)) throw new Error('invalid_replay_attempt');
  if (value.extraction === undefined || value.extraction === 'rejected') return null;
  if (value.extraction !== 'completed' || !['direct', 'http2', 'rendered'].some(kind =>
    value.kind === kind && value.bodyFile === `${sourceId}-${kind}.body.txt`)
    || typeof value.bodyFile !== 'string' || typeof value.bodyHash !== 'string' || !/^[a-f0-9]{64}$/.test(value.bodyHash)) {
    throw new Error('invalid_completed_capture');
  }
  return { observedAt: value.observedAt, bodyFile: value.bodyFile, bodyHash: value.bodyHash };
}

/** Consume only fields written by the acquisition and renderer capture producers. */
export function parseExtractionReplayManifest(value: unknown): ReplayRow[] {
  if (!record(value) || !Array.isArray(value.rows) || !value.rows.length || value.rows.length > 30) {
    throw new Error('replay_budget_exceeded');
  }
  const ids = new Set<string>();
  return value.rows.map(row => {
    if (!record(row) || typeof row.id !== 'string' || !/^[a-z0-9-]{3,80}$/.test(row.id) || ids.has(row.id)
      || typeof row.url !== 'string' || !Array.isArray(row.attempts) || row.attempts.length > 3) throw new Error('invalid_replay_source');
    const url = new URL(row.url);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('invalid_replay_source_url');
    const id = row.id;
    ids.add(id);
    const attempts = row.attempts.map(attempt => readCompletedAttempt(attempt, id));
    return { id, url: row.url, completed: attempts.find(attempt => attempt !== null) ?? null };
  });
}
