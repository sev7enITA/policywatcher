import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import SourceOnboardingPage from '@/app/admin/source-onboarding/page';
import { renderPage } from './render';

const date = '2026-03-01T10:00:00Z';
const item = {
  id: 'terms', rowNumber: 1, companyName: 'Archive', companySlug: 'archive', industry: 'Publishing', website: 'https://archive.example', policyName: 'Terms',
  policyType: 'terms', policyUrl: 'https://archive.example/terms', jurisdiction: 'EU', qaStatus: 'Pending', qaSummary: null, qaChecksJson: null,
  publicationDecision: 'Pending', error: null, reviewedByRole: null, reviewedAt: null, decisionByRole: null, decisionAt: null, company: null,
  discoveryCandidate: null, policy: null,
};
function queue(stage: string) {
  return Response.json({ batch: { id: 'batch', label: 'Review intake', status: 'Committed', totalItems: 1, successfulItems: 1, failedItems: 0,
    createdAt: date, updatedAt: date, actorRole: 'admin', completedAt: null, items: [{ ...item, stage }] }, recentBatches: [] });
}
afterEach(() => vi.restoreAllMocks());

it('requests a targeted private baseline after official approval and waits for persisted QA state', async () => {
  let stage = 'Proposed';
  const actions: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, opts) => {
    if (!opts?.method) return queue(stage);
    const body = JSON.parse(String(opts.body));
    actions.push({ url, body });
    if (url === '/api/admin/cron-status') return Response.json({ message: 'Local baseline queued.' });
    stage = body.action === 'start-review' ? 'OfficialReview' : 'BaselinePending';
    return Response.json({ ok: true });
  });
  renderPage(<SourceOnboardingPage />);
  await page.getByRole('button', { name: 'Start official review' }).click();
  await page.getByRole('button', { name: 'Approve official source' }).click();
  await page.getByRole('button', { name: 'Run targeted baseline' }).click();
  await expect.element(page.getByRole('status')).toHaveTextContent('Local baseline queued. Refresh this batch');
  await expect.element(page.getByRole('button', { name: 'Run scoped QA' })).not.toBeInTheDocument();
  stage = 'QaReview';
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect.element(page.getByRole('button', { name: 'Run scoped QA' })).toBeVisible();
  expect(actions).toEqual([
    { url: '/api/admin/source-onboarding/terms', body: { action: 'start-review' } },
    { url: '/api/admin/source-onboarding/terms', body: { action: 'approve-source' } },
    { url: '/api/admin/cron-status', body: { companySlug: 'archive', limit: 50 } },
  ]);
});

it('keeps publication blocked until QA and lets a held row return for explicit publication', async () => {
  let stage = 'QaReview';
  const actions: string[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (_url, opts) => {
    if (opts?.method !== 'PATCH') return queue(stage);
    const { action } = JSON.parse(String(opts.body));
    actions.push(action);
    if (actions.length === 1) return Response.json({ error: 'Baseline verification pending.' }, { status: 409 });
    stage = action === 'run-qa' ? 'Ready' : action === 'hold' ? 'Held' : 'Published';
    return Response.json({ qa: { summary: 'Stage recorded.' } });
  });
  renderPage(<SourceOnboardingPage />);
  const qa = page.getByRole('button', { name: 'Run scoped QA' });
  await qa.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Baseline verification pending.');
  await expect.element(page.getByRole('button', { name: 'Publish evidence' })).not.toBeInTheDocument();
  await qa.click();
  await page.getByRole('button', { name: 'Hold private' }).click();
  await page.getByRole('button', { name: 'Publish after hold' }).click();
  await expect.element(page.getByRole('button', { name: 'Withdraw to hold' })).toBeVisible();
  expect(actions).toEqual(['run-qa', 'run-qa', 'hold', 'publish']);
});
