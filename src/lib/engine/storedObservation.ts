import type { Observation } from './acquisition';

const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const digest = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const status = (value: unknown) => integer(value) && (value === 0 || (value >= 100 && value <= 599));
const nullableString = (value: unknown) => value === null || typeof value === 'string';

function dateValue(value: unknown): number {
  if (typeof value !== 'string' || value.length !== 24) return Number.NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value ? time : Number.NaN;
}

export function evidenceIsFresh(value: unknown, maximumAge: number, now = Date.now()): boolean {
  const age = now - dateValue(value);
  return age >= 0 && age <= maximumAge;
}

function allowedSourceUrl(value: string) {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password;
  } catch {
    return false;
  }
}

function validCache(value: unknown): boolean {
  return value === undefined || (object(value) && digest(value.key) && digest(value.profileHash)
    && nullableString(value.etag) && nullableString(value.lastModified));
}

/** The upper acquisition layer can persist failed transport observations as well as accepted captures. */
export function isStoredObservation(value: unknown): value is Observation {
  if (!object(value) || !Number.isFinite(dateValue(value.observedAt)) || !status(value.httpStatus)
    || !(value.artifactId === null || digest(value.artifactId)) || typeof value.source !== 'string'
    || typeof value.finalUrl !== 'string' || typeof value.eligible !== 'boolean' || typeof value.notModified !== 'boolean'
    || !(Array.isArray(value.reasons) && value.reasons.every(reason => typeof reason === 'string'))
    || !(Array.isArray(value.diagnostics) && value.diagnostics.every(item => object(item) && typeof item.source === 'string'
      && status(item.status) && typeof item.reason === 'string'))) return false;
  if (value.retryAfterMs !== undefined && !integer(value.retryAfterMs)) return false;
  if (!validCache(value.cache)) return false;
  return !value.eligible || (value.artifactId !== null && allowedSourceUrl(value.finalUrl)
    && ['direct', 'http2', 'rendered'].includes(value.source));
}

/** Older checkpoints may omit the first/second-capture confirmation and model outputs. */
export function validCheckpointEnvelope(value: unknown): boolean {
  if (!object(value) || !isStoredObservation(value.observation) || !digest(value.oldArtifactId)) return false;
  if (value.assessmentKey !== undefined && !digest(value.assessmentKey)) return false;
  if (value.baselineCandidateArtifactId !== undefined && !digest(value.baselineCandidateArtifactId)) return false;
  if (value.confirmation !== undefined) {
    const pair = value.confirmation;
    if (!object(pair) || typeof pair.firstRunId !== 'string' || !pair.firstRunId
      || typeof pair.secondRunId !== 'string' || !pair.secondRunId || pair.firstRunId === pair.secondRunId
      || !digest(pair.firstArtifactId) || !Number.isFinite(dateValue(pair.firstObservedAt))) return false;
  }
  return [value.analysis, value.verification].every(output => {
    if (output === undefined) return true;
    if (!object(output) || !object(output.value) || !object(output.receipt)) return false;
    const r = output.receipt;
    return typeof r.model === 'string' && typeof r.promptVersion === 'string'
      && (r.requestedModel === undefined || typeof r.requestedModel === 'string')
      && digest(r.inputHash) && digest(r.outputHash) && integer(r.inputTokens) && integer(r.outputTokens);
  });
}
