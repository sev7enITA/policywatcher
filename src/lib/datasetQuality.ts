import { stripTrailingCharacters } from './stringBoundaries.mjs';

export interface TimestampedRecord {
  checkedAt: Date;
}

export interface QualityCheckScore {
  passed: number;
  total: number;
}

/**
 * SQLite deployments upgraded through the Hostinger fallback can contain a
 * mixture of ISO-text and Prisma integer DateTime values. SQL sorts storage
 * classes before their chronological value, so normalize the already parsed
 * dates in application code before selecting the latest evidence row.
 */
export function newestTimestampedRecord<T extends TimestampedRecord>(records: readonly T[]): T | undefined {
  return records.reduce<T | undefined>((latest, record) => (
    !latest || record.checkedAt.getTime() > latest.checkedAt.getTime() ? record : latest
  ), undefined);
}

/**
 * Produce a bounded coverage score from the evaluated cells represented by
 * the gate checks. Issue occurrences remain visible separately and therefore
 * do not multiply the same missing field into an uninformative score of zero.
 */
export function calculateDatasetQualityScore(checks: readonly QualityCheckScore[]): number {
  const evaluated = checks.filter((check) => (
    Number.isFinite(check.passed)
    && Number.isFinite(check.total)
    && check.total > 0
  ));
  const total = evaluated.reduce((sum, check) => sum + check.total, 0);
  if (total === 0) return 0;
  const passed = evaluated.reduce(
    (sum, check) => sum + Math.max(0, Math.min(check.passed, check.total)),
    0,
  );
  return Math.round((passed / total) * 1000) / 10;
}

export const LIVE_CHECK_MAX_AGE_HOURS = 30;
export function hasFreshLiveCheck(
  logs: readonly { checkedAt: Date; source: string | null; status: string }[], now = Date.now(),
): boolean {
  return logs.some(log => ['direct', 'http2', 'rendered'].includes(log.source || '')
    && ['Available', 'Reviewed'].includes(log.status)
    && Number.isFinite(log.checkedAt.getTime())
    && log.checkedAt.getTime() <= now
    && now - log.checkedAt.getTime() <= LIVE_CHECK_MAX_AGE_HOURS * 60 * 60 * 1000);
}

export function isCompleteRegionalImpact(impact: { riskLevel: string; impactAnalysisEn: string; impactAnalysisIt: string }): boolean {
  return ['Low', 'Medium', 'High'].includes(impact.riskLevel)
    && Boolean(impact.impactAnalysisEn.trim()) && Boolean(impact.impactAnalysisIt.trim());
}

/** Comparison key used by both the dataset audit and its repair tool. */
export function inventoryUrlKey(raw: string): string {
  const value = raw.trim();
  let end = value.length;
  // Legacy multiline values discard a fragment only on the final line.
  for (let index = value.length - 1; index >= 0; index--) {
    const character = value[index];
    if ('\r\n\u2028\u2029'.includes(character)) break;
    if (character === '#') end = index;
  }
  return stripTrailingCharacters(value.slice(0, end), '/');
}
