import type { CitizenFeed } from '../../shared/citizen';

export function publicCitizenFeed(): CitizenFeed {
  const now = new Date().toISOString();
  return {
    schemaVersion: '1.0', generatedAt: now, catalogTruncated: false,
    history: { limit: 25, hasMore: false, nextCursor: null },
    services: [
      { id: 'service-0', name: 'Paper Mill', slug: 'paper-mill', website: 'https://publisher.example', policies: [
        { id: 'privacy', name: 'Privacy policy', type: 'privacy', jurisdiction: 'EU', sourceUrl: 'https://publisher.example/privacy',
          lastRetrievedAt: now, freshness: 'recent', latestChange: { id: 'change-1', publishedAt: now } },
      ] },
      { id: 'service-1', name: 'Demo Maps', slug: 'demo-maps', website: 'https://maps.example', policies: [] },
    ],
    changes: [{
      id: 'change-1', serviceId: 'service-0', policyId: 'privacy', kind: 'substantive', impact: 'not_assessed',
      publishedAt: now, detectedAt: now, summary: { en: 'Shorter retention period.', it: 'Periodo di conservazione ridotto.' },
      evidence: [{ before: 'Thirty days.', after: 'Ten days.' }],
      detailPath: '/change/change-1', evidencePath: '/api/evidence-packet/change-1',
    }],
  };
}
