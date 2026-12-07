import { buildAcquisitionKey } from './sourceReliability';
export function parseAffectedPolicyIds(raw: string): string[] {
  try {
    const ids: unknown = JSON.parse(raw);
    return Array.isArray(ids) && ids.every(id => typeof id === 'string' && id.trim().length > 0 && id.length <= 128) ? ids : [];
  } catch { return []; }
}

export function canResolveRetiredSource(issue: { retrievalKey: string; lastDetectedAt: Date; affectedPolicyIdsJson: string }, policies: Array<{ id: string; url: string; retrievalUrl: string | null; lastSuccessfulCheckDate: Date | null; dataStatus: string }>): boolean {
  const ids = parseAffectedPolicyIds(issue.affectedPolicyIdsJson);
  if (!ids.length) return false;
  return ids.every(id => {
    const p = policies.find(policy => policy.id === id);
    return p && ['Available', 'Reviewed'].includes(p.dataStatus)
      && buildAcquisitionKey(p.retrievalUrl || p.url) !== issue.retrievalKey
      && p.lastSuccessfulCheckDate && p.lastSuccessfulCheckDate > issue.lastDetectedAt;
  });
}
