export const AGENT_GATEWAY_SCHEMA_VERSION = '2026-08-26' as const;
export const AGENT_GATEWAY_MAX_RESULTS = 5;

function citationLinks(raw: string): string[] {
  const links: string[] = [];
  for (const line of raw.split('\n').map(item => item.trim()).filter(Boolean)) {
    const url = new URL(line);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid evidence citation.');
    if (url.protocol === 'https:') links.push(url.href);
  }
  return links;
}

export function parseContractBrief(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid evidence brief.');
  const brief = value as Record<string, unknown>;
  if (brief.schemaVersion !== AGENT_GATEWAY_SCHEMA_VERSION || typeof brief.release !== 'string'
    || typeof brief.resultCount !== 'number' || !Number.isSafeInteger(brief.resultCount)
    || brief.resultCount < 0 || brief.resultCount > AGENT_GATEWAY_MAX_RESULTS || typeof brief.generatedAt !== 'string'
    || !Number.isFinite(Date.parse(brief.generatedAt)) || new Date(brief.generatedAt).toISOString() !== brief.generatedAt
    || typeof brief.answerContext !== 'string' || typeof brief.boundary !== 'string' || typeof brief.citations !== 'string'
    || typeof brief.filterSummary !== 'string') throw new Error('Invalid evidence brief.');
  return { generatedAt: brief.generatedAt, resultCount: brief.resultCount, answerContext: brief.answerContext,
    boundary: brief.boundary, citations: citationLinks(brief.citations) };
}
