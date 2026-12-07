import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import PressOutreachPage from '@/app/admin/outreach/page';
import { OUTREACH_READINESS_STORAGE_KEY } from '@/lib/editorialCampaigns';
import { emptyPressMetricCounts } from '@/lib/pressMetrics';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it('persists and resets local auditor checks while withholding aggregate write controls', async () => {
  localStorage.setItem(OUTREACH_READINESS_STORAGE_KEY, JSON.stringify({ homepage: true }));
  const request = vi.spyOn(window, 'fetch').mockImplementation(async url => String(url).endsWith('/auth')
    ? Response.json({ role: 'auditor' }) : Response.json({ error: 'Metrics offline' }, { status: 503 }));
  renderPage(<PressOutreachPage />);
  await expect.element(page.getByText(/Auditor access is read-only/)).toBeVisible();
  await expect.element(page.getByText('Metrics offline')).toBeVisible();
  await expect.element(page.getByRole('button', { name: 'Record aggregate event' })).not.toBeInTheDocument();
  const homepage = page.getByRole('checkbox', { name: 'Production homepage reachable' });
  await expect.element(homepage).toBeChecked();
  await page.getByText('Pulse registry reachable', { exact: true }).click();
  expect(JSON.parse(localStorage.getItem(OUTREACH_READINESS_STORAGE_KEY)!)).toMatchObject({ homepage: true, pulse: true });
  await page.getByRole('button', { name: 'Reset checklist' }).click();
  await expect.element(homepage).not.toBeChecked();
  expect(localStorage.getItem(OUTREACH_READINESS_STORAGE_KEY)).toBe('{}');
  expect(request.mock.calls.every(([, options]) => !options?.method)).toBe(true);
});

it('records only the selected cohort, locale and event, then refreshes its aggregate counts', async () => {
  let metricReads = 0;
  const writes: unknown[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (url, options) => {
    if (String(url).endsWith('/auth')) return Response.json({ role: 'admin' });
    if (String(url).endsWith('/outreach-events')) {
      writes.push(JSON.parse(String(options?.body)));
      return writes.length === 1 ? Response.json({ error: 'Event temporarily locked' }, { status: 409 }) : Response.json({ ok: true });
    }
    metricReads++;
    const counts = emptyPressMetricCounts();
    counts.outreachOperations.byCampaign['beta27-press-fr'].reply_received = writes.length === 2 ? 1 : 0;
    return Response.json({ role: 'admin', data: { pressNewsroom: { available: true, allTime: counts, trailing30Days: counts, boundary: 'Aggregate fixture only.' } } });
  });
  renderPage(<PressOutreachPage />);
  await page.getByLabelText('Campaign cohort').selectOptions('beta27-press-fr');
  await page.getByRole('combobox', { name: /^Operation/ }).selectOptions('reply_received');
  const submit = page.getByRole('button', { name: 'Record aggregate event' });
  await submit.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Event temporarily locked');
  expect(metricReads).toBe(1);
  await submit.click();
  await expect.element(page.getByRole('status')).toHaveTextContent('Reply received recorded for beta27-press-fr.');
  const cohort = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'beta27-press-fr' }) });
  await expect.element(cohort.getByRole('cell', { name: '1 / 1 30d' })).toBeVisible();
  expect(writes).toEqual(Array(2).fill({ eventType: 'reply_received', target: 'beta27-press-fr', locale: 'fr' }));
  expect(metricReads).toBe(2);
});
