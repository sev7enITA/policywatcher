export const origin = 'https://policywatcher.online';
export const id = '5a20e7d0-39bd-4c21-8a60-7165a8c7d1aa';

export function validEnvelope() {
  return {
    schema: `${origin}/schemas/change-event-feed/v1`,
    schemaVersion: '1.0.0',
    mode: 'forward-polling',
    locale: 'it',
    count: 1,
    events: [{
      eventId: 'pwe_12345678901234567890',
      eventType: 'policy.change.published',
      schemaVersion: '1.0.0',
      occurredAt: '2026-08-18T10:20:00.000Z',
      subject: {
        changeId: id,
        company: { id: 'company_1', name: 'Acme Cloud', slug: 'acme-cloud', industry: 'Cloud' },
        policy: { id: 'policy_1', name: 'Cloud terms', type: 'Terms', jurisdiction: 'EU' },
      },
      screening: { overallRisk: 'High', overallScore: 82, summary: 'A bounded summary.', boundary: 'For human review; not legal advice.' },
      links: {
        change: `${origin}/change/${id}`,
        evidence: `${origin}/evidence/${id}`,
        evidenceJson: `${origin}/api/evidence-packet/${id}?format=json`,
      },
    }],
    boundary: 'A polling publication feed, not a live alert.',
  };
}
