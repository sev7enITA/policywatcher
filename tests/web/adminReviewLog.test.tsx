import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import ReviewLogPage from '@/app/admin/review-log/page';
import { renderPage } from './render';

const router = { bfcacheId: 'review-log', back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };
const entry = {
  id: 'event-1', actorRole: 'admin', action: 'dataset_issue_mark_verified', targetType: 'policy',
  targetId: 'sample-1', targetLabel: 'Archive notice', oldValue: null, newValue: 'verified',
  note: 'Checked "sample", archived.', metadataJson: '{"source":"registry"}', policyChangeId: null,
  createdAt: '2026-03-01T10:00:00Z',
};

afterEach(() => vi.restoreAllMocks());

it('searches audit metadata, exports only matching decisions and quotes CSV notes correctly', async () => {
  const other = { ...entry, id: 'event-2', targetId: 'sample-2', targetLabel: 'Second decision', metadataJson: null, note: null };
  vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json({ role: 'auditor', count: 2, logs: [entry, other] }));
  const blobs: Blob[] = [];
  const createUrl = vi.spyOn(URL, 'createObjectURL').mockImplementation(value => {
    if (value instanceof Blob) blobs.push(value);
    return 'blob:review-export';
  });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  renderPage(<AppRouterContext.Provider value={router}><ReviewLogPage /></AppRouterContext.Provider>);
  const search = page.getByPlaceholder('Search review events...');
  await search.fill('REGISTRY');
  await expect.element(page.getByText('Second decision')).not.toBeInTheDocument();
  await expect.element(page.getByRole('cell', { name: /from none to verified/ })).toBeVisible();
  const download = page.getByRole('button', { name: 'Export CSV' });
  await download.click();
  const [header, record, ...remaining] = (await blobs[0].text()).split('\n');
  expect(header).toBe('createdAt,actorRole,action,targetType,targetId,targetLabel,oldValue,newValue,note');
  expect(record).toContain('"sample-1","Archive notice","","verified","Checked ""sample"", archived."');
  expect(remaining).toEqual([]);
  expect(createUrl).toHaveBeenCalledTimes(1);
  expect(click).toHaveBeenCalledTimes(1);
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:review-export');
  await search.fill('unknown');
  await expect.element(download).toBeDisabled();
  await expect.element(page.getByText('No review events match the current filters.')).toBeVisible();
});

it('refreshes the log from the server and reports when the refreshed evidence cannot be read', async () => {
  const fetchLog = vi.spyOn(window, 'fetch')
    .mockResolvedValueOnce(Response.json({ role: 'admin', count: 1, logs: [entry] }))
    .mockResolvedValueOnce(Response.json({}, { status: 503 }));
  renderPage(<AppRouterContext.Provider value={router}><ReviewLogPage /></AppRouterContext.Provider>);
  await expect.element(page.getByText('Archive notice')).toBeVisible();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect.element(page.getByText('Server returned 503')).toBeVisible();
  expect(fetchLog).toHaveBeenNthCalledWith(2, '/api/admin/review-log?limit=200', { credentials: 'include' });
});
