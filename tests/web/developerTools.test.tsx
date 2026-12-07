import { expect, inject, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import WebhookReadinessClient from '@/app/developers/webhook-readiness/WebhookReadinessClient';
import RoadmapSignalComposer from '@/app/roadmap/RoadmapSignalComposer';
import { ROADMAP_SIGNAL_STORAGE_KEY } from '@/lib/roadmapSignals';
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
