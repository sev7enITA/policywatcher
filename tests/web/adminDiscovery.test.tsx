import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { PolicyDiscoveryWorkspace, type PolicyDiscoveryCandidate } from '@/components/admin/PolicyDiscoveryWorkspace';
import { renderPage } from './render';

const candidate: PolicyDiscoveryCandidate = {
  id: 'terms', name: 'Terms notice', type: 'terms', url: 'https://archive.example/terms', jurisdiction: 'EU',
  confidence: 90, discoverySource: 'legal directory', retrievalSource: 'direct', reason: 'Official terms link.', status: 'Proposed',
};
const completed = { status: 'completed', candidateCount: 1, error: null };

afterEach(() => vi.restoreAllMocks());

it('recovers an existing discovery job and keeps an unapproved candidate actionable after a stale decision', async () => {
  const changed = vi.fn();
  const writes: unknown[] = [];
  let started = false;
  let approved = false;
  vi.spyOn(window, 'fetch').mockImplementation(async (_url, options) => {
    if (options?.method === 'POST') {
      started = true;
      writes.push(JSON.parse(String(options.body)));
      return Response.json({ job: completed }, { status: 409 });
    }
    if (options?.method === 'PATCH') {
      writes.push(JSON.parse(String(options.body)));
      if (writes.length === 2) return Response.json({ error: 'Concurrent candidate update' }, { status: 409 });
      approved = true;
      return Response.json({ ok: true });
    }
    return Response.json({ candidates: started ? [{ ...candidate, status: approved ? 'Approved' : 'Proposed' }] : [], job: started ? completed : null });
  });
  renderPage(<PolicyDiscoveryWorkspace companyId="archive" companyName="Archive" isAdmin policyCount={0} onPoliciesChanged={changed} />);
  await page.getByRole('button', { name: 'Discover policies' }).click();
  await expect.element(page.getByRole('link', { name: candidate.url })).toHaveAttribute('href', candidate.url);
  await page.getByRole('button', { name: 'Reject source' }).click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Concurrent candidate update');
  expect(changed).not.toHaveBeenCalled();
  await page.getByRole('button', { name: 'Approve source' }).click();
  await expect.element(page.getByText('0 awaiting review · 1 approved')).toBeVisible();
  expect(writes).toEqual([{ companyId: 'archive' }, { candidateId: 'terms', decision: 'reject' }, { candidateId: 'terms', decision: 'approve' }]);
  expect(changed).toHaveBeenCalledTimes(1);
});

it('keeps onboarding active on first-scan failure and hands off only after a successful launch', async () => {
  vi.spyOn(window, 'fetch').mockImplementation(async () => Response.json({ candidates: [{ ...candidate, status: 'Approved' }], job: completed }));
  const scan = vi.fn().mockRejectedValueOnce(new Error('Worker paused')).mockResolvedValueOnce(undefined);
  const workflow = vi.fn();
  renderPage(<PolicyDiscoveryWorkspace companyId="archive" companyName="Archive" isAdmin policyCount={1}
    onRunFirstScan={scan} onPoliciesChanged={vi.fn()} onWorkflowStateChange={workflow} />);
  const start = page.getByRole('button', { name: 'Run first monitoring scan' });
  await start.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Worker paused');
  expect(workflow).toHaveBeenLastCalledWith(true);
  await start.click();
  await expect.element(start).not.toBeInTheDocument();
  expect(workflow).toHaveBeenLastCalledWith(false);
  expect(scan).toHaveBeenCalledTimes(2);
});

it('shows manual fallback when the saved search produced no verified sources', async () => {
  vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({ candidates: [], job: { ...completed, candidateCount: 0 } }));
  renderPage(<PolicyDiscoveryWorkspace companyId="archive" companyName="Archive" isAdmin={false} policyCount={0} onPoliciesChanged={vi.fn()} />);
  await expect.element(page.getByText('No verified policy sources were found.')).toBeVisible();
  await expect.element(page.getByRole('link', { name: 'Open manual fallback' })).toHaveAttribute('href', '/admin/companies#company-archive');
  await expect.element(page.getByRole('button', { name: 'Discover policies' })).not.toBeInTheDocument();
});

it('recovers a refused launch, polls a new job and leaves the published candidate awaiting human review', async () => {
  const running = { status: 'running', candidateCount: 0, error: null };
  const fetch = vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({ candidates: [], job: null }))
    .mockResolvedValueOnce(Response.json({ error: 'Worker is offline.' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ job: running }, { status: 202 }))
    .mockResolvedValueOnce(Response.json({ candidates: [], job: running }))
    .mockResolvedValueOnce(Response.json({ candidates: [candidate], job: completed }));
  const changed = vi.fn();
  renderPage(<PolicyDiscoveryWorkspace companyId="archive" companyName="Archive" isAdmin policyCount={0} onPoliciesChanged={changed} />);
  const launch = page.getByRole('button', { name: 'Discover policies' });
  await launch.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Worker is offline.');
  await launch.click();
  await expect.element(page.getByText('Searching official sources now')).toBeVisible();
  await expect.element(page.getByRole('heading', { name: candidate.name }), { timeout: 8000 }).toBeVisible();
  await expect.element(page.getByText('1 awaiting review · 0 approved')).toBeVisible();
  expect(changed).not.toHaveBeenCalled();
  expect(fetch.mock.calls.map(([, opts]) => opts?.method || 'GET')).toEqual(['GET', 'POST', 'POST', 'GET', 'GET']);
}, 15_000);
