import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import EvidenceQualityPage from '@/app/admin/evidence-quality/page';
import { renderPage } from './render';

const policy = { id: 'terms', name: 'Terms', jurisdiction: 'EU', company: { name: 'Archive' } };
const reference = { id: 'reference', service: 'Archive', title: 'Archived terms', commitSha: 'sample-revision', blobId: 'sample-blob', recordedAt: '2026-03-01T10:00:00Z',
  referenceUrl: 'https://archive.example/revision', status: 'pending', jurisdiction: 'EU', attribution: 'Example archive', license: 'CC BY 4.0' };
const summary = 'Retention now lasts one year.';
const passage = 'Stored documents are kept for one year.';
const evidenceHash = 'b'.repeat(64);

function openWorkspace(role = 'admin') {
  const submitted: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, options) => {
    if (options?.method === 'POST') {
      const body = JSON.parse(String(options.body));
      submitted.push(body);
      return Response.json(body.action === 'compare' ? { matchedLines: 2 } : { next: 'Decision recorded.' });
    }
    if (String(url).endsWith('metricsOnly=1')) return Response.json({ metrics: { citationSupport: { percent: 50, numerator: 1, denominator: 2 }, falsePositiveShare: { percent: null }, staleReviews: 1 } });
    if (String(url).endsWith('changeId=change')) return Response.json({ evidenceHash, change: { aiSummaryEn: summary, aiSummaryIt: 'La conservazione dura un anno.', oldSnapshot: { text: 'Previous duration.' }, newSnapshot: { text: passage } } });
    return Response.json({ role, changes: [{ id: 'change', policy }], policies: [policy], references: [reference], referenceScope: 'EU archive metadata.',
      held: [{ policyId: policy.id, reason: 'extraction_baseline_missing', checkedAt: reference.recordedAt, policy: { ...policy, currentHash: evidenceHash } }] });
  });
  renderPage(<EvidenceQualityPage />);
  return submitted;
}

afterEach(() => vi.restoreAllMocks());

it('ties a citation verdict to the frozen evidence hash, claim and source passage', async () => {
  const submitted = openWorkspace();
  await expect.element(page.getByText('50% (1/2)')).toBeVisible();
  await page.getByRole('combobox', { name: /^Recent change/ }).selectOptions('change');
  await page.getByRole('button', { name: 'Load evidence' }).click();
  await page.getByText('AI summaries and before/after source passages').click();
  await expect.element(page.getByText(passage, { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: /^Review metric/ }).selectOptions('ai_citation');
  await page.getByRole('combobox', { name: 'Verdict' }).selectOptions('pass');
  await page.getByLabelText('Exact claim from the displayed AI summary').fill(summary);
  await page.getByLabelText(/Exact source passage/).fill(passage);
  const save = page.getByRole('button', { name: 'Save human review' });
  await expect.element(save).toBeDisabled();
  const note = 'I verified the duration in the cited clause.';
  await page.getByLabelText('Review rationale', { exact: true }).fill(note);
  await save.click();
  await expect.element(page.getByRole('status')).toHaveTextContent('Decision recorded.');
  expect(submitted).toEqual([{ changeId: 'change', evidenceHash, metric: 'ai_citation', verdict: 'pass', claim: summary, quote: passage, note }]);
});

it('requires comparison scope and rights, clears submitted external text, and keeps reference mapping separately confirmed', async () => {
  const submitted = openWorkspace();
  await page.getByRole('combobox', { name: /^Recent change/ }).selectOptions('change');
  await page.getByRole('button', { name: 'Load evidence' }).click();
  const rightsBasis = 'Original text prepared for this comparison.';
  const externalText = 'Independent locally written comparison.';
  const external = page.getByLabelText('External text');
  await external.fill(externalText);
  await page.getByLabelText('Basis for processing this text').fill(rightsBasis);
  const compare = page.getByRole('button', { name: /Compare without storing/ });
  await expect.element(compare).toBeDisabled();
  await page.getByRole('checkbox', { name: /I checked equivalent/ }).click();
  await compare.click();
  await expect.element(external).toHaveValue('');
  await expect.element(page.getByText(/"matchedLines": 2/)).toBeVisible();
  await page.getByRole('combobox', { name: /^Reference/ }).selectOptions(reference.id);
  await expect.element(page.getByRole('link', { name: /Open archived version/ })).toHaveAttribute('href', reference.referenceUrl);
  await page.getByRole('combobox', { name: /^Existing PolicyWatcher/ }).selectOptions(policy.id);
  const note = 'The archived terms and current source cover the same EU service.';
  await page.getByLabelText('Mapping/rejection rationale').fill(note);
  const map = page.getByRole('button', { name: 'Map metadata' });
  await expect.element(map).toBeDisabled();
  await page.getByRole('checkbox', { name: /I reviewed applicability/ }).click();
  await map.click();
  await expect.element(page.getByRole('status')).toHaveTextContent('Decision recorded.');
  expect(submitted).toEqual([{ action: 'compare', changeId: 'change', evidenceHash, externalText, scopeConfirmed: true, rightsBasis },
    { action: 'reference_review', id: reference.id, status: 'mapped', policyId: policy.id, scopeConfirmed: true, note }]);
});

it('keeps baseline-replacement requests disabled for auditors even after entering a rationale', async () => {
  const submitted = openWorkspace('auditor');
  await page.getByLabelText('Baseline review rationale').fill('Read and verified the historical extraction evidence.');
  await expect.element(page.getByRole('button', { name: /Request reviewed baseline/ })).toBeDisabled();
  expect(submitted).toEqual([]);
});
