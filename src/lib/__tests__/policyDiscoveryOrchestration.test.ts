import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { discoverPolicySources } from '../policyDiscovery';
import { fetchDiscoveryDocument, scrapePolicyText, type ScrapeResult } from '../scraper';

vi.mock('../scraper', () => ({
  fetchDiscoveryDocument: vi.fn(),
  scrapePolicyText: vi.fn(),
}));

const official = 'https://orbit.example.org';
const company = { name: 'Orbit', website: official };
const html = new Map<string, string>();
const results = new Map<string, ScrapeResult>();

function publish(path: string, text: string, source = 'direct', finalUrl = official + path) {
  results.set(official + path, {
    status: 'ok', text, hash: createHash('sha256').update(text).digest('hex'),
    finalUrl, source, reason: '', httpStatus: 200, attempts: 1,
    diagnostics: [{ source, status: 'ok', finalUrl }],
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  html.clear();
  results.clear();
  vi.mocked(fetchDiscoveryDocument).mockImplementation(async url => {
    const content = html.get(url);
    return {
      status: content === undefined ? 'unavailable' : 'ok',
      content: content ?? '', finalUrl: url, reason: content === undefined ? 'missing' : '',
      source: 'direct', httpStatus: content === undefined ? 404 : 200, diagnostics: [],
    };
  });
  vi.mocked(scrapePolicyText).mockImplementation(async url => results.get(url) ?? {
    status: 'unavailable', text: '', hash: '', finalUrl: url, reason: 'missing',
    httpStatus: 404, attempts: 1, source: 'none',
  });
});

describe('offline orchestration of policy source discovery', () => {
  it('combines legal hubs and nested sitemaps and returns only verified candidates with their provenance', async () => {
    html.set(official + '/', '<a href="/legal">Legal</a><a href="/privacy-help">Privacy help</a>');
    html.set(official + '/robots.txt', 'Sitemap: ' + official + '/regional-sitemap.xml');
    html.set(official + '/regional-sitemap.xml', '<urlset><url><loc>' + official + '/us/privacy-notice</loc></url></urlset>');
    html.set(official + '/legal', '<a href="/documents/terms">Terms of Service</a><a href="/documents/terms?utm_source=footer#one">Terms of Service</a>');
    publish('/documents/terms', 'Terms of Service. Last updated January 1. These terms apply to our services.', 'rendered', official + '/current/terms');
    publish('/us/privacy-notice', 'Privacy Notice. Your rights and applicable law.', 'wayback', 'https://archive.example.net/capture');
    publish('/privacy-help', 'Contact the support team to change your settings.');
    const candidates = await discoverPolicySources(company);
    expect(candidates).toHaveLength(2);
    const [live, historical] = candidates;
    expect(live).toMatchObject({ type: 'terms', jurisdiction: 'Global', url: official + '/current/terms', discoverySource: 'legal-hub:direct', retrievalSource: 'rendered' });
    expect(live.diagnostics[0]?.finalUrl).toBe(live.url);
    expect(historical).toMatchObject({ type: 'privacy', jurisdiction: 'US', url: official + '/us/privacy-notice', discoverySource: 'nested-sitemap:direct', retrievalSource: 'wayback' });
    expect(historical.reason).toMatch(/human confirmation/i);
    expect(historical.confidence).toBeLessThan(live.confidence);
    expect(vi.mocked(scrapePolicyText).mock.calls.filter(([url]) => url.endsWith('/documents/terms'))).toHaveLength(1);
  });

  it('follows an exact brand homepage from a directory and restricts fallback path guesses to that brand site', async () => {
    const directory = 'https://directory.example.com';
    const profile = directory + '/profiles/orbit';
    html.set(profile, '<a href="' + official + '/">Orbit</a><a href="https://unrelated.example.net/">Sponsor</a>');
    publish('/uk/legal/terms', 'Terms of Service. Last revised November 1.');
    const candidates = await discoverPolicySources({ name: 'Orbit', website: profile });
    expect(candidates).toMatchObject([{ url: official + '/uk/legal/terms', type: 'terms', jurisdiction: 'UK', discoverySource: 'common-path-probe-locale' }]);
    expect(candidates[0].reason).toMatch(/confirm organizational ownership/);
    const verified = vi.mocked(scrapePolicyText).mock.calls.map(([url]) => url);
    expect(verified.length).toBeGreaterThan(0);
    expect(verified.every(url => new URL(url).origin === official)).toBe(true);
    expect(vi.mocked(fetchDiscoveryDocument).mock.calls.some(([url]) => url.includes('unrelated'))).toBe(false);
  });

  it('keeps bounded, distinct same-market candidates and skips help articles with incidental mentions', async () => {
    const pages = Array.from({ length: 8 }, (_, index) => '/documents/privacy-' + index);
    const article = '/answer/123';
    html.set(official + '/', [
      ...pages.map(path => '<a href="' + path + '">Privacy Policy</a>'),
      '<a href="' + article + '">Where to change your privacy settings</a>',
    ].join(''));
    for (const path of pages) publish(path, 'Privacy Policy. Your rights and governing law.');
    const candidates = await discoverPolicySources(company);
    expect(candidates).toHaveLength(4);
    expect(new Set(candidates.map(candidate => candidate.url)).size).toBe(4);
    expect(candidates.every(candidate => candidate.type === 'privacy' && candidate.jurisdiction === 'Global')).toBe(true);
    const checks = vi.mocked(scrapePolicyText).mock.calls.map(([url]) => url);
    expect(checks.filter(url => pages.includes(new URL(url).pathname))).toHaveLength(5);
    expect(checks).not.toContain(official + article);
  });

  it('reports an interrupted discovery run to the job caller instead of reporting an empty success', async () => {
    vi.mocked(fetchDiscoveryDocument).mockRejectedValueOnce(new Error('retrieval interrupted'));
    await expect(discoverPolicySources(company)).rejects.toThrow('retrieval interrupted');
    expect(scrapePolicyText).not.toHaveBeenCalled();
  });

  it('continues past unavailable documents, rejected pages and missing fallback sources', async () => {
    html.set(official + '/', '<a href="/legal">Legal hub</a><a href="/child-sitemap.xml">Sitemap</a>');
    publish('/privacy', 'This week in privacy: tips for newsletter subscribers.');
    const candidates = await discoverPolicySources(company);
    expect(candidates).toEqual([]);
    expect(fetchDiscoveryDocument).toHaveBeenCalledWith(official + '/legal');
    expect(fetchDiscoveryDocument).toHaveBeenCalledWith(official + '/child-sitemap.xml');
    expect(scrapePolicyText).toHaveBeenCalledWith(official + '/privacy');
  });
});
