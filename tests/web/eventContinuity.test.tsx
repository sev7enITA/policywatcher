import { describe, expect, inject, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import EventContinuityPage from '@/app/developers/event-continuity/page';
import { EVENT_CONTINUITY_STORAGE_KEY } from '@/lib/eventContinuity';
import { renderPage } from './render';

describe('public event continuity page', () => {
  it('requires an explicit request and displays a server failure before retrying', async () => {
    const load = vi.spyOn(window, 'fetch');
    try {
      load.mockResolvedValueOnce(Response.json({ error: 'Public feed temporarily unavailable' }, { status: 503 }));
      renderPage(<EventContinuityPage />);
      await expect.element(page.getByRole('heading', { name: 'Event feed continuity' })).toBeVisible();
      await expect.element(page.getByRole('button', { name: 'Resume from checkpoint' })).toBeDisabled();
      expect(load).not.toHaveBeenCalled();
      await page.getByRole('button', { name: 'Inspect current window' }).click();
      await expect.element(page.getByRole('status')).toHaveTextContent('Public feed temporarily unavailable');
      expect(load).toHaveBeenCalledTimes(1);
      load.mockResolvedValueOnce(Response.json({
        schemaVersion: '1.0', locale: 'en', events: [], nextCursor: null, hasMore: false, initialWindowTruncated: false,
      }));
      await page.getByRole('button', { name: 'Inspect current window' }).click();
      await expect.element(page.getByRole('status')).toHaveTextContent('Initial window inspected: 0 events');
      expect(load.mock.calls[1][0]).toBe('/api/v1/change-events?limit=25&lang=en');
    } finally {
      load.mockRestore();
    }
  });
});

it('resumes from an explicitly saved public cursor and clears the local copy on request', async () => {
  const sample = inject('eventWindow');
  const request = vi.spyOn(window, 'fetch').mockResolvedValueOnce(Response.json(sample))
    .mockResolvedValueOnce(Response.json({ ...sample, events: [], nextCursor: sample.nextCursor }));
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  try {
    renderPage(<EventContinuityPage />);
    const resume = page.getByRole('button', { name: 'Resume from checkpoint' });
    await expect.element(resume).toBeDisabled();
    await page.getByRole('button', { name: 'Inspect current window' }).click();
    await expect.element(page.getByRole('region', { name: 'Public event ledger' })).toHaveTextContent('Magnolia Press');
    expect(localStorage.getItem(EVENT_CONTINUITY_STORAGE_KEY)).toBeNull();
    await page.getByRole('button', { name: 'Save latest' }).click();
    const checkpoint = JSON.parse(localStorage.getItem(EVENT_CONTINUITY_STORAGE_KEY)!);
    expect(checkpoint.cursor).toBe(sample.nextCursor);
    expect(checkpoint.observedEventCount).toBe(1);
    await page.getByRole('button', { name: 'Copy cursor' }).click();
    expect(copy).toHaveBeenCalledWith(sample.nextCursor);
    await resume.click();
    await expect.element(page.getByRole('heading', { name: 'No new public events' })).toBeVisible();
    expect(new URL(String(request.mock.calls[1][0]), location.origin).searchParams.get('cursor')).toBe(sample.nextCursor);
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect.element(resume).toBeDisabled();
    expect(localStorage.getItem(EVENT_CONTINUITY_STORAGE_KEY)).toBeNull();
    expect(request).toHaveBeenCalledTimes(2);
  } finally { copy.mockRestore(); request.mockRestore(); }
});
