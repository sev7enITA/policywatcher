import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import SourceReliabilityPage from '@/app/admin/source-reliability/page';
import { renderPage } from './render';

const date = '2026-03-01T10:00:00Z';

function reliability(role: 'admin' | 'auditor', status = 'Recovered') {
  const issue = {
    id: 'terms', retrievalKey: 'example-terms', status, reasonCode: 'source_timeout',
    reasonLabel: 'Source timeout', sourceHost: 'terms.example', sourcePath: '/terms',
    sourceHref: 'https://terms.example/terms', totalFailures: 3, consecutiveFailures: 0,
    firstDetectedAt: date, lastDetectedAt: date, recoveredAt: date, resolvedAt: status === 'Resolved' ? date : null,
    lastCheckAt: date, lastSuccessfulCheckAt: date, suggestedAction: 'Confirm the recovered document.',
    affectedPolicies: [{ id: 'policy-1', company: 'Sample Publisher', policy: 'Terms', jurisdiction: 'EU' }],
  };
  return {
    role, generatedAt: date, inventory: {
      policyRecords: 1, uniqueRetrievalKeys: 1, duplicateRetrievalGroups: 0, publicEvidencePolicies: 0,
      withheldPolicies: 1, historicalReferences: 0, duplicateGroups: [],
    },
    remediationIssues: [issue], sourceMigrations: [], scanRuns: [],
    remediationSummary: { returned: 1, total: 1, limit: 50, boundary: 'Current evidence.', counts: {
      open: Number(status === 'Open'), watching: 0, recovered: Number(status === 'Recovered'), resolved: Number(status === 'Resolved'),
    } },
    nextAction: { issueId: issue.id, status, sourceHost: issue.sourceHost, label: 'Review recorded source recovery', guidance: issue.suggestedAction },
    boundary: 'Acquisition records in this fixture.',
  };
}

afterEach(() => vi.restoreAllMocks());

it('lets auditors filter by company, status and reason, inspect evidence and see baseline limits', async () => {
  vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json(reliability('auditor')));
  renderPage(<SourceReliabilityPage />);
  await page.getByRole('button', { name: 'Review evidence' }).click();
  expect(document.activeElement?.id).toMatch(/^(ledger|mobile)-issue-terms$/);
  await page.getByPlaceholder('Host, key, company or policy').fill('PUBLISHER');
  await page.getByRole('combobox', { name: /^Reason/ }).selectOptions('source_timeout');
  await expect.element(page.getByText('1 result', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: /^Status/ }).selectOptions('Watching');
  await expect.element(page.getByRole('heading', { name: 'No filter matches' })).toBeVisible();
  await page.getByRole('button', { name: 'Reset search' }).click();
  await expect.element(page.getByRole('button', { name: 'Clear filters' })).toBeDisabled();
  await page.getByText('Inventory and scan diagnostics').click();
  await expect.element(page.getByRole('heading', { name: /No policy currently passes/ })).toBeVisible();
  await expect.element(page.getByRole('link', { name: 'Evidence method' })).toHaveAttribute('href', '/methodology/confidence');
  await expect.element(page.getByRole('button', { name: 'Close recovered issue' })).not.toBeInTheDocument();
});

it('cancels closure, retains the recovered entry after a rejected write, and reloads closed and reopened states', async () => {
  const writes: unknown[] = [];
  let status = 'Recovered';
  vi.spyOn(window, 'fetch').mockImplementation(async (_url, options) => {
    if (options?.method !== 'PATCH') return Response.json(reliability('admin', status));
    const patch = JSON.parse(String(options.body));
    writes.push(patch);
    if (writes.length === 1) return Response.json({ error: 'Concurrent remediation update' }, { status: 409 });
    status = patch.status;
    return Response.json({ ok: true });
  });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
  renderPage(<SourceReliabilityPage />);
  const close = page.getByRole('button', { name: 'Close recovered issue' });
  await close.click();
  expect(confirm).toHaveBeenCalledWith('Confirm that you want to close this recovered issue.');
  expect(writes).toHaveLength(0);
  await close.click();
  await expect.element(page.getByText('Concurrent remediation update')).toBeVisible();
  await close.click();
  await expect.element(page.getByText('Recovered issue closed.')).toBeVisible();
  await page.getByRole('button', { name: 'Reopen issue' }).click();
  await expect.element(page.getByText('Resolved issue reopened for investigation.')).toBeVisible();
  await expect.element(page.getByRole('button', { name: 'Reopen issue' })).not.toBeInTheDocument();
  expect(writes).toEqual(['Resolved', 'Resolved', 'Open'].map(value => ({ issueId: 'terms', status: value })));
});
