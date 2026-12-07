/// <reference types="node" />
// @vitest-environment jsdom
import { createRequire } from 'node:module';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EvidenceCard } from '../src/components/EvidenceCard';
import { Explainer } from '../src/components/Explainer';
import { validateFeed } from '../src/domain/changeEvent';
import { AppStateProvider } from '../src/state/AppState';
import { CitizenStateProvider } from '../src/state/CitizenState';
import Services from '../app/(tabs)/watchlist';
import Choices from '../app/(tabs)/choices';
import Home from '../app/(tabs)/index';
import CitizenDetail from '../app/citizen/[id]';
import { feed } from './fixtures/citizen-feed';
import EvidenceDetail from '../app/change/[id]';
import Collection from '../app/(tabs)/collection';
import Companion from '../app/(tabs)/companion';
import Notice from '../app/notice';
import Support from '../app/support';
import { COPY } from '../src/i18n/copy';
import { id, origin, validEnvelope } from './fixtures/public-feed';
import { DEFAULT_PREFERENCES } from '../src/domain/storageCodec';
import { loadCitizenCache, loadPreferences, readRawPreferences, saveCitizenCache, savePreferences } from '../src/services/storage';

const navigation = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), navigate: vi.fn() }));
const speech = vi.hoisted(() => ({ speak: vi.fn(), stop: vi.fn(), getAvailableVoicesAsync: vi.fn() }));
const params: Record<string, string | string[]> = {};
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');
  return {
    router: navigation,
    useLocalSearchParams: () => params,
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});
vi.mock('expo-sqlite/kv-store', () => ({ default: {} }));
vi.mock('expo-haptics', () => ({}));
vi.mock('expo-file-system', () => ({ File: class {}, Paths: {} }));
vi.mock('expo-sharing', () => ({}));
vi.mock('expo-speech', () => speech);
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({ default: () => null }));
vi.mock('react-native-safe-area-context', async () => ({ SafeAreaView: (await import('react-native')).View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

let root: Root;
let container: HTMLDivElement;
let requests: ReturnType<typeof vi.fn<typeof fetch>>;
const staticAssets = createRequire(import.meta.url).extensions;
const previousPng = staticAssets['.png'];

async function display(screen: ReactElement) {
  await act(async () => {
    root.render(<AppStateProvider><CitizenStateProvider>{screen}</CitizenStateProvider></AppStateProvider>);
  });
}

async function waitForFeedRequest(query: string) {
  await act(async () => {
    await vi.waitFor(() => expect(requests.mock.calls.some(([input]) => String(input).includes(query))).toBe(true));
  });
}

function button(label: string) {
  const match = Array.from(container.querySelectorAll<HTMLElement>('[role="button"],[role="radio"],button'))
    .find(el => el.getAttribute('aria-label') === label || el.textContent === label);
  if (!match) throw new Error('Button missing: ' + label + '\n' + container.textContent);
  return match;
}

async function press(label: string) {
  await act(async () => button(label).click());
}

async function enterText(label: string, value: string) {
  const field = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[aria-label="${label}"]`);
  if (!field) throw new Error('Missing input: ' + label);
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  await act(async () => {
    setter!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  staticAssets['.png'] = mod => { mod.exports = 'data:image/png;base64,'; };
  localStorage.clear();
  await savePreferences({ ...DEFAULT_PREFERENCES, locale: 'en' });
  for (const key of Object.keys(params)) delete params[key];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  requests = vi.fn<typeof fetch>(async input => {
    const url = new URL(String(input));
    if (url.pathname === '/api/v1/citizen-feed') return Response.json(feed());
    if (url.pathname === '/api/v1/change-events') return Response.json({ ...validEnvelope(), locale: 'en' });
    throw new Error('Unexpected public request: ' + url.pathname);
  });
  vi.stubGlobal('fetch', requests);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  localStorage.clear();
  if (previousPng) staticAssets['.png'] = previousPng;
  else delete staticAssets['.png'];
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('citizen journeys on the companion web surface', () => {
  it.each([
    ['12345678-1234-4123-8123-123456789abc', true],
    ['out-of-window', false], [['ambiguous', 'record'], false], [undefined, false],
  ] as const)('shows a website fallback only for IDs the public page can resolve', async (value, visible) => {
    if (typeof value === 'string') params.id = value;
    else if (value) params.id = [...value];
    await display(<CitizenDetail />);
    expect(container.textContent?.includes('Open the public record on the website')).toBe(visible);
  });

  it('keeps voluntary follows and country on device and requires confirmation to erase them', async () => {
    await display(<Services />);
    await press('Follow OpenAI');
    await press('France');
    let preferences = await loadPreferences();
    expect(preferences.citizen.country).toBe('fr');
    expect(preferences.watchlist).toEqual(['openai']);
    await display(<Choices />);
    await press('Clear local services and choices');
    await press('Cancel');
    expect((await loadPreferences()).citizen.followed).toHaveLength(1);
    await press('Clear local services and choices');
    await press('Confirm local deletion');
    preferences = await loadPreferences();
    expect(preferences.citizen.followed).toEqual([]);
    expect(preferences.watchlist).toEqual([]);
    expect(requests.mock.calls.every(([, options]) => !options?.body)).toBe(true);
  });

  it('records a review and bookmarks a published change locally', async () => {
    params.id = 'new';
    await display(<CitizenDetail />);
    await press('Save this change');
    await press('I have reviewed this change');
    const preferences = await loadPreferences();
    expect(preferences.citizen.savedChangeIds).toEqual(['new']);
    expect(preferences.citizen.choices[0]).toMatchObject({ changeId: 'new', status: 'reviewed' });
    await display(<Choices />);
    await press('Prepare a support draft');
    expect(navigation.push).toHaveBeenCalledWith(expect.stringMatching(/^\/support\?choice=/));
    await press('Remove this choice');
    await press('Remove from saved');
    expect((await loadPreferences()).citizen.choices).toEqual([]);
    expect((await loadPreferences()).citizen.savedChangeIds).toEqual([]);
  });

  it('matches a private notice locally and erases its text on request', async () => {
    await display(<Notice />);
    const label = 'Paste text or a link, up to 20 KiB';
    await enterText(label, 'My private OpenAI notice');
    await press('Find matches on this device');
    expect(container.textContent).toContain('Possible matches');
    expect(container.textContent).toContain('OpenAI');
    expect(JSON.stringify(requests.mock.calls)).not.toContain('private OpenAI');
    await press('Clear text');
    expect(container.querySelector('textarea')?.value).toBe('');
    expect(container.textContent).not.toContain('Possible matches');
  });

  it('previews a question without sending it and offers recovery if export fails', async () => {
    params.change = 'new';
    await display(<Support />);
    await enterText('My question, optional', 'What is the effective date?');
    expect(container.textContent).toContain('What is the effective date?');
    expect(JSON.stringify(requests.mock.calls)).not.toContain('effective date');
    const blob = vi.fn(() => { throw new Error('Storage unavailable'); });
    vi.stubGlobal('URL', class extends URL { static createObjectURL = blob; });
    await press('Download .txt draft');
    expect(container.textContent).toContain('Export unavailable');
    expect(blob).toHaveBeenCalledOnce();
  });

  it('saves a published record, advances its review status and removes it', async () => {
    params.id = id;
    await display(<EvidenceDetail />);
    await waitForFeedRequest('change-events');
    expect(container.textContent).toContain('Cloud terms');
    await press(COPY.en.detail.save);
    await display(<Collection />);
    await press(COPY.en.review.next + ': ' + COPY.en.review.unreviewed);
    expect((await loadPreferences()).collection[0]?.status).toBe('reviewing');
    await press(COPY.en.review.next + ': ' + COPY.en.review.reviewing);
    expect((await loadPreferences()).collection[0]?.status).toBe('reviewed');
    await display(<EvidenceDetail />);
    await press(COPY.en.detail.remove);
    expect((await loadPreferences()).collection).toEqual([]);
  });

  it('switches language in settings and refreshes the publication feed in that locale', async () => {
    await display(<Companion />);
    await press('IT' + COPY.en.companion.italian);
    await waitForFeedRequest('lang=it');
    expect((await loadPreferences()).locale).toBe('it');
    expect(requests.mock.calls.some(([url]) => String(url).includes('lang=it'))).toBe(true);
    expect(container.textContent).toContain(COPY.it.companion.title);
  });

  it('reads the selected summary on request and keeps it readable if no voice is installed', async () => {
    params.id = 'new';
    await display(<CitizenDetail />);
    speech.getAvailableVoicesAsync.mockResolvedValueOnce([]);
    await press('Listen to summary');
    expect(container.textContent).toContain('Speech unavailable');
    speech.getAvailableVoicesAsync.mockResolvedValueOnce([{ language: 'en-GB' }]);
    await press('Listen to summary');
    expect(speech.speak).toHaveBeenCalledWith(expect.stringContaining('A change'), expect.objectContaining({ language: 'en-GB' }));
    await press('Stop listening');
    expect(button('Listen to summary')).toBeTruthy();
  });

  it('uses only the public cursor to load older records and persists just the first window', async () => {
    await saveCitizenCache(feed());
    await display(<Services />);
    await press('Follow OpenAI');
    await display(<Home />);
    expect(container.textContent).toContain('A change');
    const page = feed();
    page.changes = [{ ...page.changes[0]!, id: 'older', summary: { en: 'An earlier change', it: 'Una modifica precedente' }, detailPath: '/change/older', evidencePath: '/api/evidence-packet/older' }];
    page.history = { limit: 25, nextCursor: null, hasMore: false };
    const handler = requests.getMockImplementation()!;
    requests.mockImplementation(async (input, options) => {
      if (new URL(String(input)).searchParams.has('cursor')) return Response.json(page);
      return handler(input, options);
    });
    await press('Load earlier changes');
    expect(container.textContent).toContain('An earlier change');
    expect(container.textContent).toContain('A change');
    const cursorRequest = requests.mock.calls.find(([input]) => new URL(String(input)).searchParams.has('cursor'))!;
    expect(new URL(String(cursorRequest[0])).search).toBe('?cursor=public-cursor');
    expect(cursorRequest[1]?.credentials).toBe('omit');
    expect((await loadCitizenCache())?.changes.map(change => change.id)).toEqual(['new']);
    await display(<Services />);
    await press('Unfollow OpenAI');
    await display(<Home />);
    expect(container.textContent).toContain('Start with your services');
  });

  it('restores a cached window when offline and labels its source', async () => {
    await saveCitizenCache(feed());
    requests.mockRejectedValue(new Error('offline'));
    await display(<Services />);
    expect(container.textContent).toContain('OpenAI');
    expect(container.textContent).toContain('Device copy. Freshness and new changes need checking.');
  });

  it('keeps damaged preferences available for backup until the user confirms a reset', async () => {
    const key = 'policywatcher.companion.preferences.v2';
    localStorage.setItem(key, 'damaged preferences');
    await display(<Choices />);
    expect(await readRawPreferences()).toBe('damaged preferences');
    await press('Ripristina le preferenze locali');
    await press('Annulla ripristino');
    expect(await readRawPreferences()).toBe('damaged preferences');
    await press('Ripristina le preferenze locali');
    await press('Conferma ripristino completo');
    expect((await loadPreferences()).citizen).toEqual(DEFAULT_PREFERENCES.citizen);
    expect(container.textContent).not.toContain('Recupera il salvataggio locale');
  });

  it('opens the source record from an evidence card and keeps watch and save independent', async () => {
    const validated = validateFeed(validEnvelope(), origin);
    if (!validated.ok) throw new Error(validated.reason);
    const event = validated.feed.events[0]!;
    await display(<><EvidenceCard event={event} index={0} /><Explainer /></>);
    await waitForFeedRequest('change-events');
    await press(COPY.en.card.watch);
    await press(COPY.en.card.save);
    expect((await loadPreferences()).watchlist).toEqual([event.company.id]);
    await press(COPY.en.card.watching);
    expect((await loadPreferences()).collection[0]?.changeId).toBe(id);
    await press(COPY.en.card.open + ': ' + event.policy.name);
    expect(navigation.push).toHaveBeenCalledWith('/change/' + id);
    await press(COPY.en.explainer.dismiss);
    expect(container.textContent).not.toContain(COPY.en.explainer.title);
  });

  it('imports a shared collection after hydration and removes a single record locally', async () => {
    await display(<Home />);
    params.changes = id;
    await display(<Collection />);
    const [item] = (await loadPreferences()).collection;
    if (!item) throw new Error('Shared record missing');
    expect(item.changeId).toBe(id);
    await press(COPY.en.collection.remove + ': ' + item.title);
    expect((await loadPreferences()).collection).toEqual([]);
    params.changes = 'malformed';
    await display(<Collection />);
    expect(container.textContent).toContain(COPY.en.collection.invalidLink);
  });

  it('preserves the unavailable state when public requests fail and no cache exists', async () => {
    requests.mockRejectedValue(new Error('offline'));
    await display(<Home />);
    expect(container.textContent).toMatch(/unavailable/i);
    expect(container.textContent).not.toContain('A change');
  });
});
