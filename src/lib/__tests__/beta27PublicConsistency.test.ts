import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  POLICYWATCHER_RELEASE_DATE,
  POLICYWATCHER_RELEASE_DATE_LABEL,
  POLICYWATCHER_RELEASE_NAME,
  POLICYWATCHER_VERSION,
} from '../release';
import { FEATURE_ATLAS_CURRENT_RELEASE_ID, FEATURE_ATLAS_FEATURES } from '../featureAtlas';
import { pressKitReleases } from '../pressKit';
import { RELEASE_COLUMNS, RELEASE_IMPACT_ITEMS } from '../releaseImpact';

const read = (path: string) => readFileSync(path, 'utf8');

describe('PolicyWatcher 5 public consistency', () => {
  it('keeps one current release across release, impact, atlas and newsroom records', () => {
    expect(POLICYWATCHER_VERSION).toBe('5.6.0');
    expect(POLICYWATCHER_RELEASE_NAME).toBe('Chatbot Policy Watch');
    expect(POLICYWATCHER_RELEASE_DATE).toBe('2026-11-22');
    expect(POLICYWATCHER_RELEASE_DATE_LABEL.en).toBe('22 November 2026');
    expect(FEATURE_ATLAS_CURRENT_RELEASE_ID).toBe(POLICYWATCHER_VERSION);
    expect(RELEASE_COLUMNS.filter((release) => release.state === 'current').map((release) => release.id)).toEqual([POLICYWATCHER_VERSION]);
    expect(pressKitReleases.filter((release) => release.status === 'current').map((release) => release.version)).toEqual([POLICYWATCHER_VERSION]);
    expect(pressKitReleases.find((release) => release.version === '5.2.0')?.status).toBe('archived');
    expect(pressKitReleases.find((release) => release.version === '3.9.0-beta.27')?.status).toBe('archived');
  });

  it('preserves prior waves and publishes the current acquisition wave', () => {
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'residency-assurance' && item.status === 'delivered' && item.startRelease === '3.9.0-beta.31')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'production-validation' && item.status === 'delivered' && item.startRelease === '3.9.0-beta.32')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'renderer-hardening' && item.status === 'delivered' && item.startRelease === '3.9.0-beta.33')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'source-remediation-workbench-ux' && item.status === 'delivered' && item.startRelease === '3.9.0-beta.34')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'community-signal-composer' && item.status === 'delivered' && item.startRelease === '3.9.0-beta.35')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'admin-mutation-hardening' && item.status === 'delivered' && item.startRelease === '3.9.0-beta.36')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'categorized-resource-navigation' && item.status === 'delivered' && item.startRelease === '3.9.0-beta.37')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'retrieval-deduplication-diagnostics' && item.status === 'delivered' && item.startRelease === '3.9.0-beta.37')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'github-press-kit-distribution' && item.status === 'delivered' && item.startRelease === '3.9.0-beta.38')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'managed-vps-releases' && item.status === 'delivered' && item.startRelease === '3.9.0-beta.39')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'consumer-association-civic-workspace' && item.status === 'delivered' && item.startRelease === '3.9.0-beta.40')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'ai-evalops-control-plane' && item.status === 'delivered' && item.startRelease === '3.9.0-beta.42')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'canonical-document-evidence-graph' && item.status === 'delivered' && item.startRelease === '4.0.0-beta.1')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'authoritative-publication-readiness' && item.status === 'delivered' && item.startRelease === '4.0.0-beta.1')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'production-readiness-hardening' && item.status === 'delivered' && item.startRelease === '4.0.0-beta.2')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'citizen-journey' && item.status === 'delivered' && item.startRelease === '5.0.0')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'guarded-shadow-observation' && item.status === 'delivered' && item.startRelease === '5.2.0')).toBe(true);
    expect(RELEASE_IMPACT_ITEMS.some((item) => item.id === 'chatbot-policy-watch' && item.status === 'current' && item.startRelease === POLICYWATCHER_VERSION)).toBe(true);
    expect(pressKitReleases.find((release) => release.version === '5.1.0')?.status).toBe('archived');
    expect(FEATURE_ATLAS_FEATURES.some((feature) => feature.id === 'source-remediation-workbench-ux' && feature.route?.href === '/admin/source-reliability')).toBe(true);
    expect(FEATURE_ATLAS_FEATURES.some((feature) => feature.id === 'community-signal-composer' && feature.route?.href === '/roadmap')).toBe(true);
    expect(FEATURE_ATLAS_FEATURES.some((feature) => feature.id === 'consumer-association-civic-workspace' && feature.route?.href === '/en/associations')).toBe(true);
    expect(FEATURE_ATLAS_FEATURES.some((feature) => feature.id === 'adaptive-experience-control' && feature.route?.href === '/')).toBe(true);
    expect(read('src/app/roadmap/RoadmapClient.tsx')).toContain('Administrative mutation hardening');
    expect(read('src/app/roadmap/RoadmapSignalComposer.tsx')).toContain('Browser-local signal composer');
    expect(read('src/app/admin/source-reliability/page.tsx')).toContain('Source Remediation Workbench');
    expect(read('src/proxy.ts')).toContain('evaluateAdminMutationBoundary');
    expect(read('docs/archive/changelog-through-4.x.md')).toContain('## 3.9.0-beta.36 - 2026-08-02');
    expect(read('docs/archive/changelog-through-4.x.md')).toContain('## 3.9.0-beta.37 - 2026-08-02');
    expect(read('docs/archive/changelog-through-4.x.md')).toContain('## 3.9.0-beta.38 - 2026-08-02');
    expect(read('docs/archive/changelog-through-4.x.md')).toContain('## 3.9.0-beta.39 - 2026-08-02');
    expect(read('docs/archive/changelog-through-4.x.md')).toContain('## 3.9.0-beta.40 - 2026-08-06');
    expect(read('docs/archive/changelog-through-4.x.md')).toContain('## 3.9.0-beta.42 - 2026-08-15');
    expect(read('docs/archive/changelog-through-4.x.md')).toContain('## 4.0.0-beta.1 - 2026-08-19');
    expect(read('docs/archive/changelog-through-4.x.md')).toContain('## 4.0.0-beta.2 - 2026-08-20');
    expect(read('docs/archive/changelog-through-4.x.md')).toContain('## 4.0.0-beta.3 - 2026-08-28');
    expect(read('scripts/package-release.sh')).toContain('docs/audit-v3.9.0-beta.40.md');
    expect(read('scripts/package-release.sh')).toContain('docs/audit-v3.9.0-beta.42.md');
    expect(read('scripts/package-release.sh')).toContain('docs/audit-v4.0.0-beta.1.md');
    expect(read('scripts/package-release.sh')).toContain('docs/audit-v4.0.0-beta.2-assessment-remediation.md');
    expect(read('scripts/package-release.sh')).toContain('docs/audit-v4.0.0-beta.3-ai-discoverability.md');
    expect(read('docs/press-release-4.0.0-beta.1-en.md')).toContain('separate Hostinger staging and production gates');
    expect(read('docs/press-release-4.0.0-beta.1-it.md')).toContain('gate separati di staging e produzione Hostinger');
    expect(read('docs/communications/policywatcher-v4-foundation-beta-follow-up-2026-08-20-en.md')).toContain('GitHub-only variant');
    expect(read('docs/releases/policywatcher-4.0.0-beta.2-github-release.md')).toContain('Status: promoted.');
    expect(read('docs/releases/policywatcher-4.0.0-beta.2-github-release.md')).toContain('v4.0.0-beta.2');
    expect(read('docs/releases/policywatcher-4.0.0-beta.3-github-release.md')).toContain('Status: deployed to staging and production');
    expect(read('docs/releases/policywatcher-4.0.0-beta.3-github-release.md')).toContain('6e561c32e68378d260db6acbe3341875b47b85c3c1d697f7cb329a588e2b0265');
    expect(read('docs/releases/policywatcher-4.0.0-beta.3-github-release.md')).toContain('Hostinger returns HTTP 429 only for `GPTBot/1.0`');
    expect(read('src/app/infographics/page.tsx')).toContain('policywatcher-v4-beta2-value-infographic-en-2026-08-20.webp');
  });
});
