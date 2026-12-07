import { load } from 'cheerio';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import ChangeEmbed, { generateMetadata } from '@/app/embed/change/[id]/page';
import PulseEmbed from '@/app/embed/pulse/[slug]/page';
import { pulseStories } from '@/lib/editorialPulse';
import { publicChangeWhere } from '@/lib/publicDataGate';

const { findFirst } = vi.hoisted(() => ({ findFirst: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: { policyChange: { findFirst } } }));
afterEach(() => { findFirst.mockReset(); vi.useRealTimers(); });

const id = '11111111-1111-4111-8111-111111111111';
const params = Promise.resolve({ id });

it('labels the AI policy score separately from revision impact and points readers to the canonical evidence', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-13T10:00:00Z'));
  findFirst.mockResolvedValue({
    policyId: 'p', createdAt: new Date('2026-10-12T10:00:00Z'), overallRisk: 'High', overallScore: 8,
    oldSnapshot: { id: 'old', policyId: 'p', text: 'We retain records for 24 months.', publicEvidence: true, version: 1 },
    newSnapshot: { id: 'new', policyId: 'p', text: 'We retain records for 12 months.', publicEvidence: true, version: 2 },
    policy: { type: 'privacy', name: 'Retention policy', company: { name: 'Magnolia Press', industry: 'Publishing' } },
  });
  const $ = load(renderToStaticMarkup(await ChangeEmbed({ params })));
  expect($('body').text()).toContain('Policy risk (AI)8/10High');
  expect($('body').text()).toContain('Change impact: not assessed.');
  const link = $('a').filter((_, el) => $(el).text().includes('View full analysis'));
  expect(link.attr('href')).toBe('/change/' + id);
  expect(link.attr('target')).toBe('_top');
  const metadata = await generateMetadata({ params });
  expect(metadata.robots).toEqual({ index: false, follow: false });
  expect(metadata.alternates?.canonical).toBe('https://policywatcher.online/change/' + id);
  expect(findFirst.mock.calls.map(([query]) => query.where)).toEqual([publicChangeWhere({ id }), publicChangeWhere({ id })]);
});

it('returns a missing page when a change has no published record', async () => {
  findFirst.mockResolvedValue(null);
  await expect(ChangeEmbed({ params })).rejects.toThrow('404');
  expect(await generateMetadata({ params })).toEqual({ title: 'PolicyWatcher Embed' });
});

it.each(pulseStories)('preserves the story citation and source permalink for $slug in both widget locales', async story => {
  for (const lang of ['en', 'it'] as const) {
    const theme = lang === 'it' ? 'dark' : 'light';
    const $ = load(renderToStaticMarkup(await PulseEmbed({ params: Promise.resolve({ slug: story.slug }), searchParams: Promise.resolve({ lang, theme }) })));
    expect($('main').attr('lang')).toBe(lang);
    expect($('main').attr('data-theme')).toBe(theme);
    expect($('h1').text()).toBe(story.headline[lang]);
    expect($('footer p').text()).toBe(story.citation[lang]);
    expect($('footer a').attr('href')).toBe('https://policywatcher.online/pulse/' + story.slug + (lang === 'it' ? '?lang=it' : ''));
  }
});
