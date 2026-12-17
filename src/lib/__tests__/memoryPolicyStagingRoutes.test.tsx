import { load } from 'cheerio';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import MemoryPilotPage, { metadata } from '@/app/staging/agent-memory/page';
import { GET } from '@/app/staging/agent-memory/signal/route';
import MemoryPolicyDiff from '@/components/MemoryPolicyDiff';
import { classifyMemoryPolicyChange } from '@/lib/memoryPolicyChange';

afterEach(() => vi.unstubAllEnvs());

function staging() {
  vi.stubEnv('POLICYWATCHER_DEPLOYMENT_TARGET', 'staging');
  vi.stubEnv('POLICYWATCHER_MEMORY_PILOT', 'true');
}

it.each([
  { lang: 'en', title: 'Conversation retention', before: 'Before · Retention', after: 'After · Retention' },
  { lang: 'it', title: 'Conservazione delle conversazioni', before: 'Prima · Conservazione', after: 'Dopo · Conservazione' },
])('renders the $lang staging diff and links it to the same signal', async ({ lang, title, before, after }) => {
  staging();
  const response = GET();
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.get('X-Robots-Tag')).toContain('noindex');
  const signal = await response.json();
  expect(signal.authority).toBe('non-authoritative-monitoring-signal');
  expect(signal.environment).toBe('synthetic-staging');
  const $ = load(renderToStaticMarkup(await MemoryPilotPage({ searchParams: Promise.resolve({ lang }) })));
  expect($('main').attr('lang')).toBe(lang);
  expect($('h1').text()).toBe(title);
  const section = $('[data-memory-diff=candidate]');
  expect(section.find('strong').map((_, row) => $(row).text()).get()).toEqual([before, after]);
  expect(section.find('blockquote').map((_, row) => $(row).text()).get())
    .toEqual(signal.comparison.findings.map((row: { text: string }) => row.text));
  expect($('a[href="/staging/agent-memory/signal"]')).toHaveLength(1);
  expect(metadata.robots).toMatchObject({ index: false, follow: false });
});

it.each([{ target: 'production', flag: 'true' }, { target: 'staging', flag: '' }])(
  'hides the page and signal unless the staging pilot is enabled ($target)', async ({ target, flag }) => {
    vi.stubEnv('POLICYWATCHER_DEPLOYMENT_TARGET', target);
    vi.stubEnv('POLICYWATCHER_MEMORY_PILOT', flag);
    const response = GET();
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('');
    await expect(MemoryPilotPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
  },
);

it.each([
  { lang: 'en' as const, empty: 'No matches in the compared passages.', unavailable: 'Memory comparison unavailable.' },
  { lang: 'it' as const, empty: 'Nessuna corrispondenza nei passaggi confrontati.', unavailable: 'Confronto sulla memoria indisponibile.' },
])('separates the $lang empty comparison from missing evidence', ({ lang, empty, unavailable }) => {
  const snapshot = { text: 'We retain chat history.', policyId: 'staging-same-document', publicEvidence: true };
  const rendered = (result: ReturnType<typeof classifyMemoryPolicyChange>) =>
    load(renderToStaticMarkup(<MemoryPolicyDiff lang={lang} result={result} />));
  expect(rendered(classifyMemoryPolicyChange(snapshot, snapshot))('[data-memory-diff=no-match]').text()).toContain(empty);
  expect(rendered(classifyMemoryPolicyChange(snapshot, null))('[data-memory-diff=not-compared]').text()).toContain(unavailable);
});
