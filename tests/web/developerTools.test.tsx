import { expect, inject, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import WebhookReadinessClient from '@/app/developers/webhook-readiness/WebhookReadinessClient';
import RoadmapSignalComposer from '@/app/roadmap/RoadmapSignalComposer';
import { createRoadmapSignalDraft, ROADMAP_SIGNAL_STORAGE_KEY, serializeRoadmapSignalDraft } from '@/lib/roadmapSignals';
import { renderPage } from './render';

it('validates the public webhook vector, detects a changed payload and restores the canonical bytes', async () => {
  renderPage(<WebhookReadinessClient {...inject('webhookReference')} />);
  const verify = page.getByRole('button', { name: 'Verify locally' });
  await verify.click();
  await expect.element(page.getByRole('heading', { name: 'Signature matches' })).toBeVisible();
  const payload = page.getByLabelText('Raw JSON payload');
  const canonical = (payload.element() as HTMLTextAreaElement).value;
  await payload.fill(canonical + ' ');
  await verify.click();
  await expect.element(page.getByText('Signature does not match', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Restore canonical vector' }).click();
  await expect.element(payload).toHaveValue(canonical);
  await verify.click();
  await expect.element(page.getByText('Signature matches', { exact: true })).toBeVisible();
});

it('carries a candidate into the roadmap draft and requires the missing decision before continuing', async () => {
  const availability = vi.fn();
  renderPage(<RoadmapSignalComposer request={{ id: 1, mode: 'candidate', title: 'Evidence receipt link', track: 'Evidence' }}
    tracks={['Evidence', 'Governance']} onDraftAvailabilityChange={availability} onClose={() => {}} />);
  const dialog = page.getByRole('dialog');
  const title = dialog.getByLabelText(/Proposal title/);
  await expect.element(title).toHaveValue('Evidence receipt link');
  await dialog.getByRole('button', { name: 'Continue to Evidence' }).click();
  await expect.element(dialog.getByRole('heading', { name: 'Name the job before the feature' })).toBeVisible();
  await dialog.getByLabelText(/Your role/).fill('Public evidence reviewer');
  await dialog.getByLabelText(/Decision or job to accomplish/).fill('Trace a published revision back to its source receipt.');
  await dialog.getByRole('button', { name: 'Continue to Evidence' }).click();
  await expect.element(dialog.getByRole('heading', { name: 'Name the job before the feature' })).not.toBeInTheDocument();
  await expect.poll(() => JSON.parse(localStorage.getItem(ROADMAP_SIGNAL_STORAGE_KEY) || '{}').fields).toMatchObject({
    title: 'Evidence receipt link', decision: 'Trace a published revision back to its source receipt.',
  });
  expect(availability).toHaveBeenCalledWith(true);
});

it('resumes an evidence proposal, previews its exact GitHub handoff and requires confirmation to remove the local draft', async () => {
  const draft = createRoadmapSignalDraft();
  draft.step = 3;
  draft.fields = {
    title: 'Verify archive evidence', track: 'Evidence', role: 'Policy researcher',
    decision: 'Find the source used for a historical change.',
    workaround: 'Manually compare the published documents in separate tabs.',
    evidenceNeed: 'A dated evidence packet with the exact archived source.',
    evidenceDepth: 'forensic', limitations: 'The date applies only to the observed version.',
    acceptanceSignal: 'A second reviewer can reopen the exact same source.',
  };
  localStorage.setItem(ROADMAP_SIGNAL_STORAGE_KEY, serializeRoadmapSignalDraft(draft));
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  try {
    renderPage(<RoadmapSignalComposer request={{ id: 1, mode: 'resume' }} tracks={['Evidence']} onClose={() => undefined} onDraftAvailabilityChange={() => undefined} />);
    const dialog = page.getByRole('dialog');
    await expect.element(dialog.getByRole('heading', { name: 'Review the dossier before handoff' })).toBeVisible();
    const href = (dialog.getByRole('link', { name: 'Open reviewed proposal on GitHub' }).element() as HTMLAnchorElement).href;
    const target = new URL(href);
    expect(target.hostname).toBe('github.com');
    expect(target.pathname.toLowerCase()).toBe('/sev7enita/policywatcher/issues/new');
    expect(target.searchParams.get('body')).toContain(draft.fields.acceptanceSignal);
    await dialog.getByRole('button', { name: 'Copy proposal' }).click();
    expect(copy).toHaveBeenCalledWith(target.searchParams.get('title') + '\n\n' + target.searchParams.get('body'));
    await dialog.getByRole('button', { name: 'Reset and delete local draft' }).click();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(localStorage.getItem(ROADMAP_SIGNAL_STORAGE_KEY)).toContain(draft.fields.title);
    await dialog.getByRole('button', { name: 'Reset and delete local draft' }).click();
    await dialog.getByRole('button', { name: 'Delete draft', exact: true }).click();
    await expect.element(dialog.getByRole('heading', { name: 'Name the job before the feature' })).toBeVisible();
    expect(localStorage.getItem(ROADMAP_SIGNAL_STORAGE_KEY)).toBeNull();
  } finally { copy.mockRestore(); }
});
