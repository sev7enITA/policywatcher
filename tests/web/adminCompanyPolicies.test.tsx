import { afterEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import CompanyManagerPage from '@/app/admin/companies/page';
import { renderPage } from './render';

const date = '2026-03-01T10:00:00Z';
const policy = { id: 'terms', name: 'Terms', type: 'terms', url: 'https://archive.example/terms', retrievalUrl: null as string | null, sourceMigrationPending: false,
  sourceMigrationRequestedAt: null, jurisdiction: 'EU', currentHash: 'e'.repeat(64), dataStatus: 'Available', ingestionMethod: 'http',
  lastCheckDate: date, lastSuccessfulCheckDate: date, updatedAt: date, snapshots: [{ id: 'snap' }], _count: { changes: 1, snapshots: 1 } };
const company = { id: 'archive', name: 'Example Archive', slug: 'archive', industry: 'Cloud/SaaS', website: 'https://archive.example', logo: null, createdAt: date, policies: [policy], _count: { policies: 1 } };
function mountRegistry() {
  const router = { bfcacheId: 'company-test', back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };
  renderPage(<AppRouterContext.Provider value={router}><CompanyManagerPage /></AppRouterContext.Provider>);
}

afterEach(() => vi.restoreAllMocks());

it('separates the canonical citation from an updated acquisition endpoint and queues a replacement baseline', async () => {
  const mirror = 'https://archive.example/legal/terms.pdf';
  const note = 'Verified the official PDF against the canonical citation.';
  let saved = false;
  const writes: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, options) => {
    if (String(url).startsWith('/api/admin/policy-discovery?')) return Response.json({ candidates: [], job: null });
    if (options?.method === 'PATCH') {
      writes.push(JSON.parse(String(options.body)));
      saved = writes.length > 1;
      return saved ? Response.json({ changed: true, requiresRebaseline: true }) : Response.json({ error: 'Concurrent configuration change.' }, { status: 409 });
    }
    const updated = { ...policy, retrievalUrl: saved ? mirror : null, sourceMigrationPending: saved };
    return Response.json({ role: 'admin', companies: [{ ...company, policies: [updated] }] });
  });
  mountRegistry();
  await page.getByRole('button', { name: 'Expand Example Archive policies' }).click();
  await page.getByRole('button', { name: 'Edit source' }).click();
  await expect.element(page.getByLabelText('Public canonical URL')).toHaveValue(policy.url);
  await page.getByLabelText('Official acquisition URL (optional)').fill(mirror);
  await page.getByLabelText('Operator note').fill(note);
  const save = page.getByRole('button', { name: 'Save & queue baseline' });
  await save.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Concurrent configuration change.');
  await save.click();
  await expect.element(page.getByText('Baseline pending', { exact: true })).toBeVisible();
  await expect.element(page.getByText(/next successful scan will establish/)).toBeVisible();
  await expect.element(page.getByRole('link', { name: mirror })).toHaveAttribute('href', mirror);
  expect(writes).toEqual(Array(2).fill({ id: policy.id, url: policy.url, retrievalUrl: mirror, note }));
});

it('validates required policy fields and sends a scoped trimmed source on creation', async () => {
  const writes: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, options) => {
    if (String(url).startsWith('/api/admin/policy-discovery?')) return Response.json({ job: null, candidates: [] });
    if (options?.method === 'POST') {
      writes.push(JSON.parse(String(options.body)));
      return Response.json({ success: true });
    }
    return Response.json({ role: 'admin', companies: [company] });
  });
  mountRegistry();
  await page.getByRole('button', { name: 'Expand Example Archive policies' }).click();
  await page.getByRole('button', { name: 'Add Policy' }).click();
  const add = page.getByRole('button', { name: 'Add Policy' });
  await add.click();
  await expect.element(page.getByText('Name and URL are required.')).toBeVisible();
  await page.getByLabelText('Policy Name').fill(' Privacy notice ');
  await page.getByLabelText('URL', { exact: true }).fill('https://archive.example/privacy');
  await page.getByRole('combobox', { name: /^Jurisdiction/ }).selectOptions('EU');
  await add.click();
  await expect.element(page.getByLabelText('Policy Name')).not.toBeInTheDocument();
  expect(writes).toEqual([{ companyId: company.id, name: 'Privacy notice', url: 'https://archive.example/privacy', retrievalUrl: null, type: 'privacy', jurisdiction: 'EU' }]);
});

it('requires the exact company name after a cancelled deletion before refreshing the registry', async () => {
  const writes: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, options) => {
    if (options?.method === 'DELETE') {
      writes.push({ url, body: JSON.parse(String(options.body)) });
      return Response.json({ success: true });
    }
    return Response.json({ role: 'admin', companies: writes.length ? [] : [company] });
  });
  mountRegistry();
  const trigger = page.getByTitle('Delete company');
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Delete company' });
  await dialog.getByLabelText(/Type the company name/).fill('example archive');
  const confirm = dialog.getByRole('button', { name: 'Delete Company' });
  await expect.element(confirm).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await trigger.click();
  await expect.element(dialog.getByLabelText(/Type the company name/)).toHaveValue('');
  await dialog.getByLabelText(/Type the company name/).fill(company.name);
  await confirm.click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(trigger).not.toBeInTheDocument();
  expect(writes).toEqual([{ url: '/api/admin/companies?id=archive', body: { confirmName: company.name, confirmToken: 'DELETE_COMPANY' } }]);
});

it('lets the operator retry the same source edit after a network interruption', async () => {
  let writes = 0;
  vi.spyOn(window, 'fetch').mockImplementation(async (url, opts) => {
    if (String(url).startsWith('/api/admin/policy-discovery?')) return Response.json({ job: null, candidates: [] });
    if (opts?.method === 'PATCH') {
      if (++writes === 1) throw new TypeError('Network interrupted');
      return Response.json({ changed: false });
    }
    return Response.json({ role: 'admin', companies: [company] });
  });
  mountRegistry();
  await page.getByRole('button', { name: 'Expand Example Archive policies' }).click();
  await page.getByRole('button', { name: 'Edit source' }).click();
  const note = page.getByLabelText('Operator note');
  await note.fill('Verified the current source, awaiting confirmation.');
  const save = page.getByRole('button', { name: 'Save & queue baseline' });
  await save.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Unable to confirm the source update.');
  await expect.element(note).toHaveValue('Verified the current source, awaiting confirmation.');
  await save.click();
  await expect.element(page.getByText('No source changes detected.')).toBeVisible();
  expect(writes).toBe(2);
});

it('filters the company map by region with the keyboard and restores the registry', async () => {
  const other = { ...company, id: 'museum', name: 'Museum', slug: 'museum', policies: [{ ...policy, id: 'museum-us', jurisdiction: 'US' }] };
  vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({ role: 'auditor', companies: [company, other] }));
  mountRegistry();
  const eu = page.getByRole('button', { name: 'Filter by European Union' });
  await expect.element(eu).toBeVisible();
  (eu.element() as SVGElement).focus();
  await userEvent.keyboard('{Enter}');
  const archive = page.getByRole('button', { name: 'Expand Example Archive policies' });
  const museum = page.getByRole('button', { name: 'Expand Museum policies' });
  await expect.element(archive).toBeVisible();
  await expect.element(museum).not.toBeInTheDocument();
  await userEvent.keyboard('{Enter}');
  await expect.element(museum).toBeVisible();
  const uk = page.getByRole('button', { name: 'Filter by United Kingdom' });
  (uk.element() as SVGElement).focus();
  await userEvent.keyboard(' ');
  await expect.element(page.getByText('No companies match the selected region filter (UK).')).toBeVisible();
  await page.getByRole('button', { name: /Clear Filter/ }).click();
  await expect.element(archive).toBeVisible();
});

it('rechecks the stored company baseline after the worker finishes and releases onboarding only on verified evidence', async () => {
  let starts = 0;
  let polls = 0;
  const submissions: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, opts) => {
    if (url === '/api/admin/cron-status') {
      if (opts?.method === 'POST') {
        starts++;
        submissions.push(JSON.parse(String(opts.body)));
        return Response.json({ accepted: true });
      }
      polls++;
      return Response.json({ isRunning: false, lastResult: { errors: 0, partial: starts === 1 ? 1 : 0 } });
    }
    if (String(url).startsWith('/api/admin/policy-discovery?')) return Response.json({ job: { status: 'completed', candidateCount: 1, error: null }, candidates: [] });
    const pending = { ...policy, currentHash: null, snapshots: [], lastSuccessfulCheckDate: null };
    return Response.json({ role: 'admin', companies: [{ ...company, policies: [polls === 2 ? policy : pending] }] });
  });
  mountRegistry();
  await page.getByRole('button', { name: 'Expand Example Archive policies' }).click();
  const run = page.getByRole('button', { name: 'Run first monitoring scan' });
  await run.click();
  await expect.element(page.getByRole('alert'), { timeout: 6000 }).toHaveTextContent('0 errors, 1 partial');
  await run.click();
  await expect.poll(() => polls, { timeout: 6000 }).toBe(2);
  await expect.element(page.getByText('Baseline: Available', { exact: true })).toBeVisible();
  await expect.element(run).not.toBeInTheDocument();
  expect(submissions).toEqual(Array(2).fill({ companySlug: 'archive', limit: 1 }));
});

it('sends a deletion only for an exact policy name and keeps the selected record after a rejected request', async () => {
  let removed = false;
  const writes: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, opts) => {
    if (String(url).startsWith('/api/admin/policy-discovery?')) return Response.json({ job: null, candidates: [] });
    if (opts?.method === 'DELETE') {
      writes.push({ url, body: JSON.parse(String(opts.body)) });
      removed = writes.length === 2;
      return removed ? Response.json({ ok: true }) : Response.json({ error: 'Policy was updated. Retry deletion.' }, { status: 409 });
    }
    return Response.json({ role: 'admin', companies: [{ ...company, policies: removed ? [] : [policy] }] });
  });
  vi.spyOn(window, 'prompt').mockReturnValueOnce('terms').mockReturnValue(policy.name);
  mountRegistry();
  await page.getByRole('button', { name: 'Expand Example Archive policies' }).click();
  const remove = page.getByTitle('Delete policy');
  await remove.click();
  expect(writes).toEqual([]);
  await remove.click();
  await expect.element(page.getByText('Policy was updated. Retry deletion.')).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await remove.click();
  await expect.element(page.getByText('No policies tracked for this company yet.')).toBeVisible();
  expect(writes).toEqual(Array(2).fill({ url: '/api/admin/policies?id=terms', body: { confirmName: 'Terms', confirmToken: 'DELETE_POLICY' } }));
});

it('keeps new company fields on transport failure and opens the stored registry entry despite a discovery outage', async () => {
  const writes: unknown[] = [];
  const created = { ...company, slug: 'archive-monitor', logo: '#123456', policies: [], _count: { policies: 0 } };
  const fetch = vi.spyOn(window, 'fetch').mockImplementation(async (url, opts) => {
    if (String(url).startsWith('/api/admin/policy-discovery?')) return Response.json({ job: null, candidates: [] });
    if (opts?.method === 'POST') {
      writes.push(JSON.parse(String(opts.body)));
      if (writes.length === 1) throw new Error('Temporary interruption');
      return Response.json({ company: created, discoveryError: 'Company saved; discovery queue temporarily offline.' });
    }
    return Response.json({ role: 'admin', companies: writes.length > 1 ? [created] : [] });
  });
  mountRegistry();
  await page.getByRole('button', { name: 'Add Company', exact: true }).click();
  await page.getByPlaceholder('e.g. OpenAI').fill(created.name);
  await page.getByPlaceholder('auto-generated').fill(created.slug);
  await page.getByLabelText('Industry').selectOptions(created.industry);
  await page.getByLabelText('Website', { exact: true }).fill(created.website);
  await page.getByPlaceholder('#6366f1').fill(created.logo);
  const save = page.getByRole('button', { name: 'Create Company + Discover Policies' });
  await save.click();
  await expect.element(page.getByText('Network error. Please try again.')).toBeVisible();
  await expect.element(page.getByPlaceholder('auto-generated')).toHaveValue(created.slug);
  await save.click();
  await expect.element(page.getByRole('heading', { name: 'Example Archive policy onboarding' })).toBeVisible();
  await expect.element(save).not.toBeInTheDocument();
  await expect.element(page.getByText('Company saved; discovery queue temporarily offline.')).toBeVisible();
  const body = { name: created.name, slug: created.slug, industry: created.industry, website: created.website, logo: created.logo };
  expect(writes).toEqual([body, body]);
  expect(fetch.mock.calls.filter(([url, opts]) => url === '/api/admin/companies' && !opts?.method)).toHaveLength(2);
});
