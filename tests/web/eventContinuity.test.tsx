import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import EventContinuityPage from '@/app/developers/event-continuity/page';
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
