/** All query contracts that use this guard accept scalar parameters. Array/stream endpoints define their own grammar. */
export function hasOnlySingleQueryFields(params: URLSearchParams, allowed: readonly string[]): boolean {
  const seen = new Set<string>();
  for (const key of params.keys()) {
    if (seen.has(key) || !allowed.includes(key)) return false;
    seen.add(key);
  }
  return true;
}

/** Company IDs are opaque and industry labels may be operator-defined. */
export function isBoundedQueryText(value: string, limit: number): boolean {
  return value.length <= limit && value.trim().length > 0 && !/\p{Cc}/u.test(value);
}

export function parsePublicApiLocale(raw: string | null): 'en' | 'it' | null {
  if (raw === null || raw === '') return 'en';
  if (raw === 'en' || raw === 'it') return raw;
  return null;
}

/** Admin list scopes may use legacy, non-UUID record identifiers. */
export function hasValidRecordQuery(params: URLSearchParams, allowed: readonly string[], ids = allowed): boolean {
  return hasOnlySingleQueryFields(params, allowed)
    && ids.every(key => {
      const value = params.get(key);
      return value === null || isBoundedQueryText(value, 128);
    });
}

/** Both audit log screens start at 100 and cap a positive request at 250 records. */
export function parseAuditLogLimit(params: URLSearchParams): number | null {
  if (!hasOnlySingleQueryFields(params, ['limit'])) return null;
  const raw = params.get('limit');
  if (raw === null) return 100;
  const limit = Number(raw);
  return /^\d+$/.test(raw) && Number.isSafeInteger(limit) && limit >= 1 ? Math.min(limit, 250) : null;
}
