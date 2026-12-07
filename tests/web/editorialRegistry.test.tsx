import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import PulseIndex from '@/app/pulse/page';
import StoryPage from '@/app/pulse/[slug]/page';
import { pulseBeatLabels, pulseStories } from '@/lib/editorialPulse';
import { renderPage } from './render';

afterEach(() => vi.restoreAllMocks());

it('filters editorial leads by beat and carries the Italian language into story links', async () => {
  const first = pulseStories[0];
  const other = pulseStories.find(story => story.beat !== first.beat)!;
  renderPage(<PulseIndex />);
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Italiano' }).click();
  await main.getByRole('button', { name: pulseBeatLabels[first.beat].it }).click();
  await expect.element(main.getByRole('heading', { name: first.headline.it })).toBeVisible();
  await expect.element(main.getByRole('heading', { name: other.headline.it })).not.toBeInTheDocument();
  expect([...document.querySelectorAll('main article a')].some(link => link.getAttribute('href') === '/pulse/' + first.slug + '?lang=it')).toBe(true);
  await main.getByRole('button', { name: 'Tutte' }).click();
  await expect.element(main.getByRole('heading', { name: other.headline.it })).toBeVisible();
});

it('copies the exact public citation and localized embeddable figure for an approved story', async () => {
  const story = pulseStories.find(row => row.slug === 'public-evidence-publication-gate')!;
  const request = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({}));
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  renderPage(await StoryPage({ params: Promise.resolve({ slug: story.slug }), searchParams: Promise.resolve({ lang: 'it' }) }));
  await page.getByRole('button', { name: 'Copia citazione' }).click();
  expect(copy.mock.calls[0][0]).toBe(story.citation.it);
  await page.getByRole('button', { name: 'Copia codice embed' }).click();
  const figure = new DOMParser().parseFromString(copy.mock.calls[1][0], 'text/html').querySelector('iframe');
  expect(figure?.src).toBe('https://policywatcher.online/embed/pulse/public-evidence-publication-gate?lang=it&theme=light');
  expect(figure?.title).toContain(story.headline.it);
  expect(request.mock.calls.filter(([url]) => url === '/api/press-metrics').map(([, options]) => JSON.parse(String(options?.body)).eventType)).toEqual(['pulse_story_view', 'citation_copy', 'embed_copy']);
});
