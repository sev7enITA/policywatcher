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
