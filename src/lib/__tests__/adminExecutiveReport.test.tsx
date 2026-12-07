import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ExecutiveStudyPage from '@/app/admin/executive-study/page';
import { createSessionToken } from '../adminAuth';
import type { InternalStudyPayload } from '../internalExecutiveStudyTypes';

const cookie = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: cookie }) }));
vi.mock('next/cache', () => ({ unstable_noStore: () => {} }));

const document: InternalStudyPayload = {
  version: 1, researchCutoff: '2026-03-01', datasets: {}, sources: [], chapters: [],
  copy: { strings: { heroTitle: 'Synthetic executive report', confidentialityLabel: 'Local study fixture' }, scenarioInterpretation: { low: 'Lower case.', base: 'Base fixture case.', high: 'Upper fixture case.' },
    recommendationItems: [], thesisItems: [], businessColumns: [], readinessCards: [], methodologyItems: [] },
};
let directory: string;
let fixturePath: string;
beforeEach(async () => {
  cookie.mockReset();
  directory = await mkdtemp(join(tmpdir(), 'pw-test-study-'));
  fixturePath = join(directory, 'report.json');
  vi.stubEnv('POLICYWATCHER_INTERNAL_STUDY_PATH', fixturePath);
  vi.stubEnv('ADMIN_SESSION_HMAC_SECRET', randomBytes(32).toString('hex'));
});
afterEach(async () => { vi.unstubAllEnvs(); await rm(directory, { recursive: true, force: true }); });

it('redirects an anonymous reader before attempting to open a missing study file', async () => {
  await expect(ExecutiveStudyPage({ searchParams: Promise.resolve({}) })).rejects.toMatchObject({ digest: expect.stringContaining('/admin/login;') });
});

it.each([
  ['admin', [' HIGH ', 'low'], 'Upper fixture case.'],
  ['auditor', 'unknown', 'Base fixture case.'],
] as const)('loads only the configured fixture and normalizes the %s reader scenario', async (role, requested, description) => {
  cookie.mockReturnValue({ value: createSessionToken(role) });
  await writeFile(fixturePath, JSON.stringify(document));
  const scenario = typeof requested === 'string' ? requested : [...requested];
  const html = renderToStaticMarkup(await ExecutiveStudyPage({ searchParams: Promise.resolve({ scenario }) }));
  expect(html).toContain('Synthetic executive report');
  expect(html).toContain(description);
  expect(html).toContain(role + ' · read only');
});

it('reports a sanitized configuration error for missing, malformed, or incompatible data', async () => {
  cookie.mockReturnValue({ value: createSessionToken('auditor') });
  const read = () => ExecutiveStudyPage({ searchParams: Promise.resolve({}) });
  const message = 'Confidential study configuration is unavailable.';
  await expect(read()).rejects.toThrow(new Error(message));
  for (const invalid of ['{', JSON.stringify({ ...document, datasets: { sample: 'invalid rows' } })]) {
    await writeFile(fixturePath, invalid);
    await expect(read()).rejects.toThrow(new Error(message));
  }
});
