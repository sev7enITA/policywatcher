import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';

it('writes the public route inventory with English and Italian query results', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'policywatcher-route-inventory-'));
  vi.stubEnv('POLICYWATCHER_ROUTE_INVENTORY_OUT', directory);
  const output = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    await import('../../../docs/reports/public-document-language-2026-11-22/baseline-inventory/inventory.mjs');
    const summary = JSON.parse(readFileSync(join(directory, 'summary.json'), 'utf8'));
    const routes = ['/atlas', '/feature-atlas', '/roadmap', '/what-changed'];
    expect(summary.fourPages).toEqual(routes.map(route =>
      expect.objectContaining({ route, query_en: 'en', query_it: 'it' })));
    expect(summary.templates).toBe(summary.pages + summary.layouts);
    expect(summary.pages).toBeGreaterThan(routes.length);
  } finally {
    output.mockRestore();
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  }
});
