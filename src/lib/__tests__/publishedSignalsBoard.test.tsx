import { load } from 'cheerio';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import Leaderboard from '@/app/leaderboard/page';
import { buildLeaderboard } from '@/lib/leaderboard';
import { getLeaderboardSnapshot } from '@/lib/leaderboardData';

vi.mock('@/lib/leaderboardData', () => ({ getLeaderboardSnapshot: vi.fn() }));
afterEach(() => vi.resetAllMocks());

it('shows public movement and suspended sources in their distinct sections', async () => {
  const now = new Date();
  const base = { name: 'Privacy policy', type: 'privacy', jurisdiction: 'EU' };
  const makeCompany = (name: string) => ({ id: name, name, slug: name.toLowerCase(), industry: 'Publishing', website: 'https://example.test' });
  const snapshot = buildLeaderboard([
    { ...makeCompany('Magnolia'), policies: [{ ...base, id: 'm', dataStatus: 'Available', ingestionMethod: 'Direct scrape', lastSuccessfulCheckDate: now,
      checkLogs: [{ source: 'direct', checkedAt: now, textHash: 'published' }], snapshots: [{ publicEvidence: true }],
      changes: [{ id: 'c', overallScore: 7, overallRisk: 'High', createdAt: now }] }] },
    { ...makeCompany('River'), policies: [{ ...base, id: 'r', dataStatus: 'Unavailable', ingestionMethod: 'Suspended source',
      checkLogs: [{ source: 'none', status: 'Unavailable', checkedAt: now }] }] },
  ]);
  vi.mocked(getLeaderboardSnapshot).mockResolvedValue(snapshot);
  const $ = load(renderToStaticMarkup(await Leaderboard()));
  const section = (name: string) => $('h2').filter((_, el) => $(el).text() === name).closest('section');
  expect($('h1').text()).toBe('Policy Signals Board');
  expect(section('Public Policy Movement').text()).toContain('Magnolia');
  expect(section('Source Attention Queue').text()).toContain('River');
  expect($('a[href="/api/leaderboard"]').length).toBe(1);
});

it('tells the reader when the board is unavailable instead of representing it as an observed empty archive', async () => {
  vi.mocked(getLeaderboardSnapshot).mockRejectedValueOnce(new Error('Fixture database unavailable'));
  const $ = load(renderToStaticMarkup(await Leaderboard()));
  expect($('body').text()).toContain('Evidence signals are temporarily unavailable because the database');
});
