import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import EngineWorkspace from '@/app/admin/engine/page';
import { renderPage } from './render';

const date = '2026-03-01T10:00:00Z';
const policy = { id: 'p1', name: 'Terms', jurisdiction: 'EU', url: 'https://archive.example/terms', retrievalUrl: 'https://archive.example/terms/en', company: { name: 'Example Archive' } };
const status = { hostedPreview: false, enabled: true, publicationEnabled: true, schema: 'preview', policies: [policy], reviews: [], runs: [] };
const contract = {
  sourceUrl: policy.retrievalUrl, titleAliases: ['Archive terms'], requiredHeadings: ['Retention'], terminalText: 'Final terms section.',
  language: 'en', preferredTransport: 'direct', minimumChars: 220, maximumChars: 4000, reviewedExclusions: [], reviewNote: 'Test source boundaries and terminal section.',
};
afterEach(() => vi.restoreAllMocks());

it('locks editing after a failed contract load and preserves reviewed bounds when saving valid exclusions', async () => {
  let reads = 0;
  const writes: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, options) => {
    if (options?.method === 'POST') {
      writes.push(JSON.parse(String(options.body)));
      return Response.json({ ok: true });
    }
    if (String(url).includes('?policyId=')) {
      reads++;
      return reads === 1 ? Response.json({}, { status: 503 }) : Response.json({ contract });
    }
    return Response.json(status);
  });
  renderPage(<EngineWorkspace />);
  await page.getByRole('combobox', { name: /^Policy/ }).selectOptions(policy.id);
  const save = page.getByRole('button', { name: 'Save reviewed contract' });
  await expect.element(page.getByRole('alert')).toHaveTextContent('Unable to load the reviewed source contract');
  await expect.element(save).toBeDisabled();
  await page.getByRole('button', { name: 'Retry loading source contract' }).click();
  await expect.element(page.getByRole('link', { name: /Read the official source/ })).toHaveAttribute('href', policy.retrievalUrl);
  const titles = page.getByLabelText('Expected document titles, one per line');
  await expect.element(titles).toHaveValue('Archive terms');
  await titles.fill('Archive terms\nService terms');
  const exclusions = page.getByLabelText('Reviewed exclusions (optional JSON array)');
  await exclusions.fill('{');
  await save.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Reviewed exclusions must be valid JSON');
  await exclusions.fill('[{"selector":".banner"}]');
  await save.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('htmlSha256 must be a 64-character');
  expect(writes).toEqual([]);
  const exclusion = { selector: '.banner', htmlSha256: 'a'.repeat(64), purpose: 'non_document_ui', reviewNote: 'Verified that this node is interface copy.', dialogHeadings: ['Cookie settings'] };
  await exclusions.fill(JSON.stringify([exclusion]));
  await save.click();
  await expect.element(page.getByRole('status')).toHaveTextContent('Saved.');
  expect(writes).toEqual([{ action: 'contract', policyId: policy.id, contract: {
    ...contract, schemaVersion: 1, titleAliases: ['Archive terms', 'Service terms'], reviewedExclusions: [exclusion], reviewedAt: expect.any(String),
  } }]);
});

it('requires a rationale and fresh captures for a parser rebaseline and keeps the ordinary approval disabled', async () => {
  const review = { id: 'review', policyId: policy.id, mode: 'publish', status: 'pending', reasonsJson: JSON.stringify(['parser_upgrade_rebaseline_required']), createdAt: date };
  const writes: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, options) => {
    if (options?.method === 'POST') {
      writes.push(JSON.parse(String(options.body)));
      return Response.json({ ok: true });
    }
    if (String(url).includes('?reviewId=')) return Response.json({ review, payload: { observation: { observedAt: date, source: 'direct', httpStatus: 200 } },
      oldDocument: { text: 'Previous fixture text.' }, baselineCandidate: { text: 'New parser text.' } });
    return Response.json({ ...status, reviews: [review] });
  });
  renderPage(<EngineWorkspace />);
  await page.getByRole('button', { name: 'Inspect frozen evidence' }).click();
  const request = page.getByRole('button', { name: 'Request a newly confirmed baseline' });
  await expect.element(request).toBeDisabled();
  await page.getByText('Previous frozen text', { exact: true }).click();
  await expect.element(page.getByText('Previous fixture text.', { exact: true })).toBeVisible();
  const note = 'I reviewed both frozen extractions and their boundaries.';
  await page.getByLabelText(/Review rationale/).fill(note);
  await expect.element(page.getByRole('button', { name: 'Approve reviewed evidence' })).toBeDisabled();
  await request.click();
  await expect.element(page.getByRole('status')).toHaveTextContent('Two fresh captures are still required');
  expect(writes).toEqual([{ action: 'rebaseline', reviewId: review.id, note }]);
});

it('limits hosted preview enqueue to five observe-only policies and reports the queued result', async () => {
  const writes: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (_url, options) => {
    if (options?.method !== 'POST') return Response.json({ ...status, hostedPreview: true, worker: { active: true } });
    writes.push(JSON.parse(String(options.body)));
    return Response.json({ run: { selected: 3 } });
  });
  renderPage(<EngineWorkspace />);
  await page.getByRole('button', { name: 'Observe due policies' }).click();
  await expect.element(page.getByRole('status')).toHaveTextContent('Run accepted: 3 policies due.');
  await expect.element(page.getByRole('button', { name: 'Scan with publication gates' })).not.toBeInTheDocument();
  expect(writes).toEqual([{ action: 'enqueue', mode: 'observe', requestKey: expect.any(String), channel: 'preview', limit: 5 }]);
});

it('separates shared retrievals from finished policies and cancels outstanding work only after acknowledgement', async () => {
  const writes: unknown[] = [];
  const tasks = [
    { id: 'retrieve', kind: 'retrieval', stage: 'fetch', status: 'completed', attempt: 1, resultJson: '{"eligible":true}', policyId: null },
    { id: 'assess', kind: 'policy', stage: 'comparison', status: 'failed', attempt: 2, lastError: 'Source temporarily unavailable', policyId: policy.id },
    { id: 'next', kind: 'policy', stage: 'comparison', status: 'queued', attempt: 0, policyId: 'other' },
  ];
  vi.spyOn(window, 'fetch').mockImplementation(async (_url, opts) => {
    if (opts?.method === 'POST') {
      writes.push(JSON.parse(String(opts.body)));
      if (writes.length === 1) return Response.json({ error: 'queue_busy' }, { status: 409 });
      return Response.json({ ok: true });
    }
    return Response.json({ ...status, runs: [{ id: 'local-run', createdAt: date, selected: 2, mode: 'observe', status: writes.length > 1 ? 'cancelled' : 'running', tasks }] });
  });
  renderPage(<EngineWorkspace />);
  await page.getByText(/observe · running · 1\/2 policies/).click();
  await expect.element(page.getByRole('row').filter({ hasText: 'Shared source retrieval' })).toHaveTextContent('source accepted');
  await expect.element(page.getByRole('row').filter({ hasText: policy.company.name })).toHaveTextContent('Source temporarily unavailable');
  const cancel = page.getByRole('button', { name: 'Cancel remaining work' });
  await cancel.click();
  await expect.element(page.getByRole('status')).toHaveTextContent('queue busy');
  await cancel.click();
  await expect.element(page.getByText(/observe · cancelled · 1\/2 policies/)).toBeVisible();
  await expect.element(cancel).not.toBeInTheDocument();
  expect(writes).toEqual(Array(2).fill({ action: 'cancel', runId: 'local-run', note: 'Administrator cancelled remaining work from the Engine 6 workspace.' }));
});
