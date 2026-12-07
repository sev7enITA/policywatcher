import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';

it('writes the public route inventory with English and Italian query results', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'policywatcher-route-inventory-'));
  const repository = process.cwd();
  const reports = join(directory, 'output/audit-20261122/route-inventory');
  const output = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    mkdirSync(reports, { recursive: true });
    symlinkSync(join(repository, 'src'), join(directory, 'src'), 'dir');
    symlinkSync(join(repository, '.git'), join(directory, '.git'));
    process.chdir(directory);
    await import('../../../docs/reports/public-document-language-2026-11-22/baseline-inventory/inventory.mjs');
    const summary = JSON.parse(readFileSync(join(reports, 'summary.json'), 'utf8'));
    const routes = ['/atlas', '/feature-atlas', '/roadmap', '/what-changed'];
    expect(summary.fourPages).toEqual(routes.map(route =>
      expect.objectContaining({ route, query_en: 'en', query_it: 'it' })));
    expect(summary.templates).toBe(summary.pages + summary.layouts);
    expect(summary.pages).toBeGreaterThan(routes.length);
  } finally {
    output.mockRestore();
    process.chdir(repository);
    rmSync(directory, { recursive: true, force: true });
  }
}, 20_000);
