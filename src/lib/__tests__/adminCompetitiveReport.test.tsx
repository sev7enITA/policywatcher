import { randomBytes } from 'node:crypto';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CompetitiveAnalysisPage from '@/app/admin/competitive-analysis/page';
import { recordCompetitiveSnapshot } from '@/app/admin/competitive-analysis/actions';
import { createSessionToken } from '../adminAuth';

const fixture = vi.hoisted(() => ({
  cookie: vi.fn(), companies: vi.fn(), readiness: vi.fn(), history: vi.fn(), findSnapshot: vi.fn(), saveSnapshot: vi.fn(), revalidate: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: fixture.cookie }) }));
vi.mock('next/cache', () => ({ unstable_noStore: () => {}, revalidatePath: fixture.revalidate }));
vi.mock('../publicationReadinessServer', () => ({ getAuthoritativePublicationReadiness: fixture.readiness }));
vi.mock('../db', () => ({ db: {
  company: { findMany: fixture.companies }, policyCheckLog: { findMany: async () => [] },
  policySnapshot: { count: async () => 3 }, policyChange: { count: async () => 1 },
  sourceRemediationIssue: { count: async () => 0 }, adminReviewLog: { findMany: fixture.history },
  $transaction: async (run: (tx: unknown) => Promise<unknown>) => run({ adminReviewLog: { findFirst: fixture.findSnapshot, create: fixture.saveSnapshot } }),
} }));

function signedIn(role: 'admin' | 'auditor') {
  fixture.cookie.mockReturnValue({ value: createSessionToken(role) });
}
async function renderReport(snapshot?: string) {
  return renderToStaticMarkup(await CompetitiveAnalysisPage({ searchParams: Promise.resolve({ snapshot }) }));
}
const redirectTo = (location: string) => expect.objectContaining({ digest: expect.stringContaining(location + ';') });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('ADMIN_SESSION_HMAC_SECRET', randomBytes(32).toString('hex'));
  fixture.companies.mockResolvedValue([{ id: 'one', industry: 'Publishing' }]);
  fixture.readiness.mockResolvedValue({
    stages: ['configured', 'retrieved', 'baseline-verified', 'public', 'analysed'].map(id => ({ id, availability: 'measured', count: 1 })),
    latestCapture: { capturedAt: '2026-03-01T10:00:00Z' },
  });
  fixture.history.mockResolvedValue([]);
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it('redirects unauthenticated readers before loading any benchmark metrics', async () => {
  await expect(renderReport()).rejects.toMatchObject(redirectTo('/admin/login'));
  expect(fixture.companies).not.toHaveBeenCalled();
  expect(fixture.history).not.toHaveBeenCalled();
});

it('renders a read-only auditor report and blocks writing before any persistence call', async () => {
  signedIn('auditor');
  const html = await renderReport();
  expect(html).toContain('Auditors have read-only access to scores and history.');
  expect(html).toContain('No snapshots recorded');
  expect(html).not.toContain('>Record snapshot</button>');
  await expect(recordCompetitiveSnapshot()).rejects.toMatchObject(redirectTo('/admin/competitive-analysis?snapshot=forbidden'));
  expect(fixture.findSnapshot).not.toHaveBeenCalled();
  expect(fixture.saveSnapshot).not.toHaveBeenCalled();
});

it('records a server-derived fingerprint, deduplicates the next snapshot and renders its audit entry', async () => {
  signedIn('admin');
  fixture.findSnapshot.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'previous' });
  await expect(recordCompetitiveSnapshot()).rejects.toMatchObject(redirectTo('/admin/competitive-analysis?snapshot=created'));
  const entry = fixture.saveSnapshot.mock.calls[0][0].data;
  expect(entry.actorRole).toBe('admin');
  const stored = JSON.parse(entry.metadataJson);
  expect(stored.fingerprint).toBe(entry.targetId);
  fixture.history.mockResolvedValue([{ metadataJson: entry.metadataJson }]);
  const html = await renderReport('created');
  expect(html).toContain('Snapshot recorded in the audit ledger.');
  expect(html).toContain(stored.fingerprint.slice(0, 12));
  expect(html).toContain('A trend requires at least two distinct recorded states.');
  await expect(recordCompetitiveSnapshot()).rejects.toMatchObject(redirectTo('/admin/competitive-analysis?snapshot=unchanged'));
  expect(fixture.findSnapshot.mock.calls.map(([query]) => query.where.targetId)).toEqual([entry.targetId, entry.targetId]);
  expect(fixture.saveSnapshot).toHaveBeenCalledTimes(1);
  expect(fixture.revalidate).toHaveBeenCalledWith('/admin/competitive-analysis');
});

it('keeps unavailable metrics distinct from zero and blocks snapshot creation when core data is missing', async () => {
  signedIn('admin');
  fixture.companies.mockRejectedValue(new Error('Fixture inventory unavailable'));
  fixture.history.mockRejectedValue(new Error('Fixture audit ledger unavailable'));
  const html = await renderReport('unavailable');
  expect(html).toContain('History unavailable');
  expect(html).toContain('The operational database is unavailable.');
  expect(html).toContain('Snapshot unavailable because essential metrics are missing.');
  await expect(recordCompetitiveSnapshot()).rejects.toMatchObject(redirectTo('/admin/competitive-analysis?snapshot=unavailable'));
  expect(fixture.saveSnapshot).not.toHaveBeenCalled();
});

it('signals a failed ledger write without invalidating the current assessment', async () => {
  signedIn('admin');
  fixture.findSnapshot.mockResolvedValueOnce(null);
  fixture.saveSnapshot.mockRejectedValueOnce(new Error('Fixture ledger temporarily locked'));
  await expect(recordCompetitiveSnapshot()).rejects.toMatchObject(redirectTo('/admin/competitive-analysis?snapshot=error'));
  expect(fixture.revalidate).not.toHaveBeenCalled();
  expect(await renderReport('error')).toContain('The ledger could not save the snapshot. The current assessment is still available.');
});
