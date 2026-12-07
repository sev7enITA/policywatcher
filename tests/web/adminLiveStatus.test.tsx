import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { LiveStatusCards } from '@/app/admin/LiveStatusCards';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it('preserves usable degraded database evidence on HTTP 503 and refocuses the status region after refreshing', async () => {
  let round = 0;
  const calls: string[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async url => {
    calls.push(String(url));
    if (String(url).endsWith('/database-readiness')) {
      round++;
      return Response.json({ checkedAt: '2026-03-01T10:00:00Z', status: round === 1 ? 'degraded' : 'ready',
        schema: { missingTables: [], missingMigrations: round === 1 ? ['pending_migration'] : [] } }, { status: round === 1 ? 503 : 200 });
    }
    throw new TypeError('Protected service unavailable.');
  });
  renderPage(<LiveStatusCards role="auditor" />);
  const database = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Database', exact: true }) });
  await expect.element(database).toHaveAttribute('data-state', 'attention');
  await expect.element(database.getByRole('link', { name: /^Verify/ })).toHaveAttribute('href', '/admin/database');
  const dataset = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Dataset QA' }) });
  await expect.element(dataset).toHaveAttribute('data-state', 'unavailable');
  const region = page.getByRole('region', { name: 'Module status' });
  await page.getByRole('button', { name: 'Refresh status' }).click();
  await expect.element(database).toHaveAttribute('data-state', 'measured');
  await expect.element(region).toHaveFocus();
  expect(calls.filter(url => url === '/api/admin/database-readiness')).toHaveLength(2);
  expect(new Set(calls).size).toBe(4);
});
