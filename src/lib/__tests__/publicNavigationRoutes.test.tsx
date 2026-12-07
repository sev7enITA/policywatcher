import { load } from 'cheerio';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import WebhookPage from '@/app/developers/webhook-readiness/page';
import About from '@/app/about/page';
import Developers from '@/app/developers/page';
import Integrations from '@/app/integrations/page';
import Showcase from '@/app/showcase/page';
import Trust from '@/app/trust/page';
import Residency from '@/app/trust/residency/page';
import Evidence from '@/app/evidence/page';
import { listPublicEvidencePacketSummaries } from '@/lib/evidencePacketData';

vi.mock('@/lib/evidencePacketData', () => ({ listPublicEvidencePacketSummaries: vi.fn() }));

describe('public page navigation', () => {
  it.each([
    { render: About, title: 'About PolicyWatcher', section: 'Project repository', href: '/trust' },
    { render: WebhookPage, title: 'Webhook verification', section: 'Signature test', href: '/api/v1/manifest' },
    { render: Developers, title: 'Developer APIs and tools', section: 'Public endpoints', href: '/integrations' },
    { render: Integrations, title: 'Integrations', section: 'Integration catalog', href: '/api/v2/openapi.json' },
    { render: Showcase, title: 'Product overview', section: 'Dataset QA checks', href: '/timeline' },
    { render: Trust, title: 'Trust and quality controls', section: 'Badges and external review points', href: '/methodology/confidence' },
    { render: Residency, title: 'Residency and processor evidence', section: 'Processing and storage register', href: '/api/v1/residency-evidence' },
  ])('publishes the $title section and its reference or data destination', ({ render, title, section, href }) => {
    const $ = load(renderToStaticMarkup(render()));
    expect($('main h1').text().trim()).toBe(title);
    expect($('main h2').map((_, el) => $(el).text().trim()).get()).toContain(section);
    const destination = $('main a').filter((_, el) => $(el).attr('href') === href);
    expect(destination.length).toBeGreaterThan(0);
    expect(destination.first().text().trim()).not.toBe('');
  });

  it('distinguishes an empty evidence register from a database outage', async () => {
    vi.mocked(listPublicEvidencePacketSummaries).mockResolvedValueOnce([]);
    const empty = load(renderToStaticMarkup(await Evidence()));
    expect(empty('h3').text()).toContain('No public evidence packets are available');
    vi.mocked(listPublicEvidencePacketSummaries).mockRejectedValueOnce(new Error('fixture offline'));
    const offline = load(renderToStaticMarkup(await Evidence()));
    expect(offline('h3').text()).toContain('Evidence register temporarily unavailable');
    expect(offline('h3').text()).not.toContain('No public evidence packets are available');
  });
});
