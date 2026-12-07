import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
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
