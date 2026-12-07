import type { TestProject } from 'vitest/node';
import { buildPublicChangeEventFeed, type PublicChangeEventFeed } from '@/lib/publicChangeEvents';

declare module 'vitest' {
  interface ProvidedContext { eventWindow: PublicChangeEventFeed }
}

export default function setup(project: TestProject) {
  const change = {
    id: '11111111-1111-4111-8111-111111111111', publicPublishedAt: '2026-10-12T10:00:00Z', overallRisk: 'Medium', overallScore: 5,
    tldrEn: 'New policy edition.', tldrIt: 'Nuova edizione.', aiSummaryEn: 'New policy edition.', aiSummaryIt: 'Nuova edizione.',
    policy: { id: 'p', name: 'Retention policy', type: 'privacy', jurisdiction: 'EU', company: { id: 'm', name: 'Magnolia Press', slug: 'magnolia', industry: 'Publishing' } },
  };
  project.provide('eventWindow', buildPublicChangeEventFeed([change], { locale: 'en', limit: 25, inputCursor: null, hasMore: false, initialWindowTruncated: false }));
}
