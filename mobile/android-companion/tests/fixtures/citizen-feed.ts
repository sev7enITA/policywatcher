import type { CitizenFeed } from '../../../../shared/citizen';

export const date = '2026-10-06T12:00:00.000Z';

export function feed(): CitizenFeed {
  return {
    schemaVersion: '1.0',
    generatedAt: date,
    services: [{
      id: 'openai', name: 'OpenAI', slug: 'openai', website: 'https://openai.com',
      policies: [{
        id: 'privacy', name: 'Privacy', type: 'privacy', jurisdiction: 'global',
        sourceUrl: 'https://openai.com/privacy', lastRetrievedAt: date,
        freshness: 'recent', latestChange: { id: 'new', publishedAt: date },
      }],
    }],
    changes: [{
      id: 'new', serviceId: 'openai', policyId: 'privacy', publishedAt: date, detectedAt: date,
      summary: { it: 'Una modifica', en: 'A change' }, kind: 'substantive', impact: 'not_assessed',
      evidence: [], detailPath: '/change/new', evidencePath: '/api/evidence-packet/new',
    }],
    history: { limit: 25, hasMore: true, nextCursor: 'public-cursor' },
    catalogTruncated: false,
  };
}
