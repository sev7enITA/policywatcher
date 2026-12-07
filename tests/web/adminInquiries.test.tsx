import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import InquiriesPage from '@/app/admin/inquiries/page';
import { renderPage } from './render';

const company = { id: 'c1', name: 'Example Archive', slug: 'example-archive', website: 'https://archive.example' };
const inquiry = {
  id: 'q1', publicToken: 'inquiry-reference', status: 'Proposed', kind: 'policy change', companyHint: 'Archive',
  normalizedDomain: 'archive.example', sourceUrl: 'https://archive.example/notice', noticeDate: null,
  effectiveDate: null, policyTypesJson: '["privacy"]', matchedCompanyId: null, adminNote: null, createdAt: '2026-03-01T10:00:00Z',
};

afterEach(() => vi.restoreAllMocks());

it('keeps new-company details on validation failure and exposes the linked company after approval', async () => {
  const writes: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, options) => {
    if (url === '/api/admin/inquiries' && options?.method === 'PATCH') {
      writes.push(JSON.parse(String(options.body)));
      return writes.length === 1 ? Response.json({ error: 'Industry required' }, { status: 422 }) : Response.json({ ok: true });
    }
    const approved = writes.length === 2;
    return Response.json({ inquiries: [approved ? { ...inquiry, status: 'Onboarding', matchedCompanyId: company.id, company } : inquiry],
      companyOptions: [company], statusCounts: approved ? { Onboarding: 1 } : { Proposed: 1 } });
  });
  renderPage(<InquiriesPage />);
  const submit = page.getByRole('button', { name: 'Approve + start discovery' });
  await expect.element(page.getByRole('link', { name: 'Submitted URL' })).toHaveAttribute('href', inquiry.sourceUrl);
  await expect.element(page.getByRole('button', { name: 'Resolve to public change' })).toBeDisabled();
  await page.getByPlaceholder('Canonical name').fill('Example Archive');
  await submit.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Industry required');
  await page.getByPlaceholder('Industry').fill('Publishing');
  await submit.click();
  const payload = { inquiryId: inquiry.id, action: 'approve_new_company', companyName: 'Example Archive', website: 'https://archive.example' };
  expect(writes).toEqual([payload, { ...payload, industry: 'Publishing' }]);
  await expect.element(page.getByRole('link', { name: 'Open Company Manager / discovery' })).toHaveAttribute('href', '/admin/companies?company=c1');
  await expect.element(submit).not.toBeInTheDocument();
});

it('filters the server queue, displays terminal outcomes read-only and can retry a forbidden load', async () => {
  const requests: string[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async url => {
    requests.push(String(url));
    if (requests.length === 1) return Response.json({}, { status: 403 });
    return Response.json({ inquiries: String(url).endsWith('Resolved') ? [{ ...inquiry, status: 'Resolved' }] : [],
      companyOptions: [], statusCounts: { Resolved: 1 } });
  });
  renderPage(<InquiriesPage />);
  await expect.element(page.getByRole('alert')).toHaveTextContent('Admin access required.');
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect.element(page.getByRole('heading', { name: 'No inquiries in this state' })).toBeVisible();
  const filter = page.getByRole('button', { name: 'Resolved 1' });
  await filter.click();
  await expect.element(filter).toHaveAttribute('aria-pressed', 'true');
  await expect.element(page.getByRole('heading', { name: 'Archive' })).toBeVisible();
  await expect.element(page.getByPlaceholder('Admin note')).not.toBeInTheDocument();
  expect(requests).toEqual(['/api/admin/inquiries?status=all', '/api/admin/inquiries?status=all', '/api/admin/inquiries?status=Resolved']);
});
