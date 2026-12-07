import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import ExecutiveStudy from '@/app/admin/executive-study/ExecutiveStudyClient';
import type { InternalStudyPayload } from '@/lib/internalExecutiveStudyTypes';
import PolicyDetails from '@/components/PolicyDetails';
import { renderPage } from './render';

const study: InternalStudyPayload = {
  version: 1, researchCutoff: '2026-10-12',
  datasets: { financials: [{ year: 2026, revenue_eur_m: 2, ebitda_eur_m: 1 }], swot: [{ theme: 'Verified sources' }] },
  sources: [{ id: 'public-a', label: 'Published study methodology', href: 'https://publisher.example/methods' },
    { id: 'public-b', label: 'Market data notes', href: 'https://publisher.example/notes' }],
  chapters: [{ id: 'methodology', body: 'This illustrative dataset has two sources.' }],
  copy: { strings: { sourcesTitle: 'Evidence ledger' }, scenarioInterpretation: {
    base: 'Expected demand in this illustrative model.', high: 'Higher demand in this illustrative model.', low: 'Lower demand in this illustrative model.',
  }, recommendationItems: [], thesisItems: [], businessColumns: [], readinessCards: [], methodologyItems: [] },
};

it('switches the study scenario and filters the source ledger without changing the illustrative data', async () => {
  renderPage(<ExecutiveStudy study={study} initialScenario="base" />);
  await expect.element(page.getByText(study.copy.scenarioInterpretation.base)).toBeVisible();
  await page.getByRole('button', { name: /High.*Upside/i }).click();
  await expect.element(page.getByText(study.copy.scenarioInterpretation.high)).toBeVisible();
  expect(new URL(location.href).searchParams.get('scenario')).toBe('high');
  const search = page.getByPlaceholder('Search source ledger');
  await search.fill('methodology');
  await expect.element(page.getByText('Published study methodology', { exact: true })).toBeVisible();
  await expect.element(page.getByText('Market data notes', { exact: true })).not.toBeInTheDocument();
});

it('recovers the policy details panel and links to the official source with no published changes', async () => {
  const request = vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json({
      id: 'terms', name: 'Service terms', companyId: 'publisher', dataStatus: 'available', type: 'terms', jurisdiction: 'EU',
      company: { id: 'publisher', name: 'Demo Publisher', slug: 'publisher', industry: 'Publishing' },
      url: 'https://publisher.example/terms', ingestionMethod: 'http', lastCheckDate: null, lastSuccessfulCheckDate: null,
      snapshots: [], changes: [], checkLogs: [], siblingPolicies: [],
    }));
  try {
    renderPage(<PolicyDetails policyId="terms" onClose={() => {}} selectedRegion="EU" selectedPerspective="Individual" onDataRefresh={() => {}} lang="en" />);
    await expect.element(page.getByRole('alert')).toHaveTextContent('Unable to load policy details.');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.element(page.getByRole('heading', { name: 'Demo Publisher' })).toBeVisible();
    await expect.element(page.getByRole('link', { name: 'Open in new tab' })).toHaveAttribute('href', 'https://publisher.example/terms');
    await expect.element(page.getByText('No changes registered for this policy.')).toBeVisible();
    expect(request).toHaveBeenCalledTimes(2);
  } finally { request.mockRestore(); }
});

it('opens a specific archived version, copies its exact contents and retains the original configured source', async () => {
  const snapshot = { id: 'release-2', version: 2, createdAt: '2026-10-12T10:00:00Z', text: 'Public retention schedule.\nNotifications are optional.' };
  const sibling = { id: 'terms', name: 'Terms', type: 'terms', jurisdiction: 'EU', url: 'https://publisher.example/terms', snapshots: [snapshot] };
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({
    ...sibling, companyId: 'publisher', dataStatus: 'available', company: { id: 'publisher', name: 'Demo Publisher', slug: 'publisher', industry: 'Publishing' },
    ingestionMethod: 'http', lastCheckDate: null, lastSuccessfulCheckDate: null,
    changes: [], checkLogs: [], siblingPolicies: [sibling],
  }));
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  try {
    renderPage(<PolicyDetails policyId="terms" onClose={() => undefined} selectedRegion="EU" selectedPerspective="Individual" onDataRefresh={() => undefined} lang="en" />);
    await page.getByRole('tab', { name: 'Version Archive (1)' }).click();
    await page.getByRole('button', { name: /V2/ }).click();
    await expect.element(page.getByText('Notifications are optional.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Copy full text' }).click();
    expect(copy).toHaveBeenCalledWith(snapshot.text);
    await expect.element(page.getByRole('link', { name: 'Open configured source' })).toHaveAttribute('href', sibling.url);
    const archive = page.getByRole('link', { name: 'Wayback search' }).element() as HTMLAnchorElement;
    expect(new URL(archive.href).hostname).toBe('web.archive.org');
    await page.getByRole('tab', { name: 'Sources (1)' }).click();
    await expect.element(page.getByRole('heading', { name: 'Monitored Documents for Demo Publisher' })).toBeVisible();
    expect(request).toHaveBeenCalledOnce();
  } finally { copy.mockRestore(); request.mockRestore(); }
});

it('switches document versions and keeps the selected remediation linked to its original public instructions', async () => {
  const versions = [2, 1].map(version => ({
    id: 'notice-' + version, createdAt: '2026-10-' + (version + 10) + 'T10:00:00Z', oldSnapshot: version === 1 ? null : { version: 1 }, newSnapshot: { version },
    overallRisk: 'Medium', overallScore: 5, regionImpacts: [], diff: JSON.stringify([{ value: 'New policy section ' + version, added: true }]),
    aiTrainingOptOut: 'Available', aiDataScrapingRestricted: 'Restricted', aiIpLicensing: 'Defined', aiPromptRetention: 'Specified',
    aiSummaryEn: 'Public notice version ' + version, aiSummaryIt: 'Edizione ' + version, publicEvidence: true,
    remediationsJson: version === 2 ? JSON.stringify([{ titleEn: 'Review retention choice', titleIt: 'Verifica conservazione',
      descriptionEn: 'Read the provider instructions before deciding.', descriptionIt: 'Leggere le istruzioni della fonte.',
      actionUrl: 'https://publisher.example/retention', actionTextEn: 'Retention settings', actionTextIt: 'Impostazioni conservazione' }]) : '[]',
  }));
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({
    id: 'privacy', name: 'Privacy policy', companyId: 'publisher', dataStatus: 'available', type: 'privacy', jurisdiction: 'EU',
    company: { id: 'publisher', name: 'Demo Publisher', slug: 'publisher', industry: 'Publishing' }, url: 'https://publisher.example/privacy',
    snapshots: [], changes: versions, checkLogs: [], siblingPolicies: [],
  }));
  try {
    renderPage(<PolicyDetails policyId="privacy" onClose={() => undefined} selectedRegion="EU" selectedPerspective="Individual" onDataRefresh={() => undefined} lang="en" />);
    await page.getByRole('tab', { name: 'Remediations' }).click();
    await expect.element(page.getByRole('link', { name: 'Retention settings' })).toHaveAttribute('href', 'https://publisher.example/retention');
    await page.getByRole('button', { name: /Initial V1/ }).click();
    await expect.element(page.getByText('No specific remediations are required for this snapshot.')).toBeVisible();
    await page.getByRole('tab', { name: 'AI Governance' }).click();
    await expect.element(page.getByText('Prompt Data Retention')).toBeVisible();
    await page.getByRole('tab', { name: 'Overview & Diffs' }).click();
    await expect.element(page.getByText(/New policy section 1/)).toBeVisible();
    expect(request).toHaveBeenCalledOnce();
  } finally { request.mockRestore(); }
});
