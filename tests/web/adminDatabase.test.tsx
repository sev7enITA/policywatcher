import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import DatabasePage from '@/app/admin/database/page';
import { DatabaseRecoveryTools } from '@/app/admin/database/DatabaseRecoveryTools';
import { renderPage } from './render';

const checked = '2026-10-12T10:00:00Z';
const router = { bfcacheId: 'database-test', back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() };
afterEach(() => vi.restoreAllMocks());

it('separates missing SQLite migrations from searchable company evidence and read-only recovery', async () => {
  const inventory = [{ id: 'one', name: 'Cedar Archive', slug: 'cedar', industry: 'Publishing', website: 'https://cedar.example', logo: null,
    _count: { policies: 1 }, policies: [{ id: 'p', name: 'Archive notice', type: 'privacy', jurisdiction: 'EU', url: 'https://cedar.example/privacy', updatedAt: checked, currentHash: null, _count: { snapshots: 2, changes: 1 } }] }];
  vi.spyOn(window, 'fetch').mockImplementation(async url => String(url).endsWith('/companies')
    ? Response.json({ role: 'auditor', companies: inventory }) : Response.json({ role: 'auditor', status: 'degraded', checkedAt: checked,
      database: { provider: 'sqlite', fileReadable: true, fileWritable: false, fileSizeBytes: 2048 },
      integrity: { quickCheck: 'ok', journalMode: 'wal', foreignKeysEnabled: true, pageCount: 2, freePageCount: 0 },
      schema: { presentTableCount: 1, expectedTableCount: 2, appliedMigrationCount: 2, expectedMigrationCount: 3, missingTables: ['ArchiveEntry'], missingMigrations: ['202610_add_archive'], migrationLedgerAvailable: true },
      environment: { expectedCount: 2, configuredCount: 1, variables: [], engine: { enabled: false } }, diagnosticCode: 'schema_incomplete' }));
  renderPage(<AppRouterContext.Provider value={router}><DatabasePage /></AppRouterContext.Provider>);
  await expect.element(page.getByText('Missing migrations: 202610_add_archive')).toBeVisible();
  await expect.element(page.getByText('2.0 KB · wal journal')).toBeVisible();
  await expect.element(page.getByText(/Auditor access is read-only/)).toBeVisible();
  await expect.element(page.getByRole('button', { name: 'Export encrypted data' })).not.toBeInTheDocument();
  await expect.element(page.getByText('Archive notice')).toBeVisible();
  const search = page.getByPlaceholder('Search companies by name or industry...');
  await search.fill('no-matching-company');
  await expect.element(page.getByText('No companies match your filters.')).toBeVisible();
  await search.fill('publishing');
  await expect.element(page.getByRole('heading', { name: 'Cedar Archive' })).toBeVisible();
  await expect.element(page.getByTitle('Wayback search for this configured source')).toHaveAttribute('href', expect.stringContaining('cedar.example'));
});

it('keeps the recovery password on a failed export and clears it only after the download', async () => {
  let response = Response.json({ error: 'Export temporarily locked' }, { status: 409 });
  const request = vi.spyOn(window, 'fetch').mockImplementation(async () => response);
  const downloads: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { downloads.push(this.download); });
  renderPage(<DatabaseRecoveryTools role="admin" />);
  const input = page.getByLabelText('Encryption password');
  const submit = page.getByRole('button', { name: 'Export encrypted data' });
  await submit.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('at least 12');
  expect(request).not.toHaveBeenCalled();
  const passphrase = crypto.randomUUID();
  await input.fill(passphrase);
  await submit.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Export temporarily locked');
  await expect.element(input).toHaveValue(passphrase);
  response = new Response(new Blob(['local fixture']));
  await submit.click();
  await expect.element(page.getByRole('status')).toHaveTextContent('Encrypted backup downloaded.');
  await expect.element(input).toHaveValue('');
  expect(downloads).toEqual([expect.stringMatching(/^policywatcher-backup-encrypted-\d{4}-\d{2}-\d{2}\.enc$/)]);
  expect(request).toHaveBeenLastCalledWith('/api/admin/export-encrypted', expect.objectContaining({ method: 'POST', body: JSON.stringify({ password: passphrase }) }));
});

it('verifies a selected file and displays the returned legacy summary without importing', async () => {
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({ version: 'legacy-fixture', formatVersion: 1, exportedAt: null, scope: 'legacy-partial-export', summary: {} }));
  renderPage(<DatabaseRecoveryTools role="admin" />);
  const button = page.getByRole('button', { name: 'Decrypt and verify' });
  await expect.element(button).toBeDisabled();
  await page.getByLabelText(/Select backup file/).upload(new File(['fixture-envelope'], 'local.enc'));
  await button.click();
  await expect.element(page.getByRole('alert')).toHaveTextContent('Enter the password');
  const password = crypto.randomUUID();
  await page.getByLabelText('Backup password').fill(password);
  await button.click();
  await expect.element(page.getByRole('status')).toHaveTextContent('Legacy partial');
  await expect.element(page.getByRole('status')).toHaveTextContent('Not declared');
  await expect.element(page.getByLabelText('Backup password')).toHaveValue('');
  expect(request).toHaveBeenCalledExactlyOnceWith('/api/admin/decrypt-backup', expect.objectContaining({ method: 'POST', body: JSON.stringify({ encryptedString: 'fixture-envelope', password }) }));
});
