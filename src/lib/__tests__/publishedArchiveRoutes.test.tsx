import { load } from 'cheerio';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import HistoricalComparisons from '@/app/historical-comparisons/page';
import DevDiary, { generateMetadata } from '@/app/live-dev-diary/page';

const { records, companies } = vi.hoisted(() => ({ records: vi.fn(), companies: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: { change: { findMany: records }, company: { findMany: companies } } }));
afterEach(() => vi.resetAllMocks());

it('shows dated official versions separately from retrieval times and never infers an unstated effective date', async () => {
  const versions = [1, 2].map(n => ({
    id: 'release-' + n, sourceUrl: 'https://magnolia.example/revision-' + n, contentText: 'Data is retained for ' + n + ' months.',
    contentHash: String(n).repeat(64), capturedAt: new Date('2026-10-12T10:00:00Z'), effectiveAt: n === 1 ? new Date('2026-09-01T00:00:00Z') : null,
  }));
  companies.mockResolvedValue([{ id: 'magnolia' }]);
  records.mockResolvedValue([{ publicId: 'published-comparison', document: { title: 'Privacy policy', documentType: 'privacy', jurisdiction: 'EU',
    canonicalUrl: 'https://magnolia.example/revisions', entity: { name: 'Magnolia Press' } }, fromVersion: versions[0], toVersion: versions[1],
    summary: JSON.stringify({ olderLabel: 'September edition', newerLabel: 'October edition' }) }]);
  const $ = load(renderToStaticMarkup(await HistoricalComparisons({ searchParams: Promise.resolve({ documents: 'privacy', company: 'magnolia' }) })));
  expect($('main h2').text()).toBe('Magnolia Press: Privacy policy');
  expect($('article').first().text()).toContain('2026-09-01');
  expect($('article').last().text()).toContain('Not separately established');
  expect($('article a').map((_, el) => $(el).attr('href')).get()).toEqual(versions.map(row => row.sourceUrl));
  expect($('article pre').map((_, el) => $(el).text()).get()).toEqual(versions.map(row => row.contentText));
  expect(records.mock.calls[0][0].where).toMatchObject({ publicEvidence: true, fromVersion: { publicEvidence: true }, toVersion: { publicEvidence: true },
    document: { documentType: { in: ['privacy'] }, entity: { legacyCompanyId: { in: ['magnolia'] } } } });
});

it.each([
  { lang: 'en', title: 'A tour of the PolicyWatcher interface', slides: 'Open the interactive slides' },
  { lang: 'it', title: 'Tour dell’interfaccia di PolicyWatcher', slides: 'Apri le slide interattive' },
])('links the $lang diary episode to its English deck and localized methodology', async ({ lang, title, slides }) => {
  const props = { searchParams: Promise.resolve({ lang }) };
  const $ = load(renderToStaticMarkup(await DevDiary(props)));
  expect($('#episode-title').text()).toBe(title);
  const deck = $('a').filter((_, el) => $(el).text().includes(slides));
  expect(deck.attr('hreflang')).toBe('en');
  expect(deck.attr('href')).toBeTruthy();
  expect($('main a[href^="/methodology/confidence"]').length).toBe(1);
  expect((await generateMetadata(props)).alternates?.canonical).toBeTruthy();
});
