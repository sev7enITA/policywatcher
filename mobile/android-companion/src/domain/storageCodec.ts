import type { Locale } from './changeEvent';
import type { CollectionItem, ReviewStatus } from './collection';
import { CITIZEN_MAX_SERVICES, emptyCitizenPreferences, parseCitizenPreferences, type CitizenPreferences } from '../../../../shared/citizen';

export interface PersistedPreferences {
  version: 3;
  citizen: CitizenPreferences;
  locale: Locale;
  watchlist: string[];
  collection: CollectionItem[];
  explainerDismissed: boolean;
  seenEventIds: string[];
}

type LegacyPreferences = {
  version?: 1 | 2 | 3;
  citizen?: unknown;
  locale?: unknown;
  watchlist?: unknown;
  collection?: unknown;
  onboardingSeen?: unknown;
  explainerDismissed?: unknown;
  seenEventIds?: unknown;
};

export const DEFAULT_PREFERENCES: PersistedPreferences = {
  version: 3,
  citizen: emptyCitizenPreferences(),
  locale: 'it',
  watchlist: [],
  collection: [],
  explainerDismissed: false,
  seenEventIds: [],
};

const reviewStates = new Set<ReviewStatus>(['unreviewed', 'reviewing', 'reviewed']);
const stringArray = (value: unknown, max: number) => Array.isArray(value)
  ? value.filter((item): item is string => typeof item === 'string').slice(0, max)
  : [];

// Version 1–3 writers stored UTC ISO timestamps; old items with no date used the epoch.
function migratedCollectionDate(value: unknown): string {
  const unknownDate = '1970-01-01T00:00:00.000Z';
  if (typeof value !== 'string' || value.length > 35) return unknownDate;
  const iso = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value);
  if (!iso) return unknownDate;
  const calendarDate = value.slice(0, 10);
  const day = Date.parse(calendarDate);
  const time = Date.parse(value);
  if (!Number.isFinite(day) || !Number.isFinite(time) || new Date(day).toISOString().slice(0, 10) !== calendarDate) return unknownDate;
  return new Date(time).toISOString();
}

export function migratePreferences(value: unknown): PersistedPreferences {
  if (!value || typeof value !== 'object') return { ...DEFAULT_PREFERENCES };
  const legacy = value as LegacyPreferences;
  const collection = Array.isArray(legacy.collection)
    ? legacy.collection.flatMap((candidate) => {
        if (!candidate || typeof candidate !== 'object') return [];
        const item = candidate as Partial<CollectionItem>;
        if (typeof item.changeId !== 'string') return [];
        return [{
          changeId: item.changeId,
          title: typeof item.title === 'string' ? item.title.slice(0, 240) : 'Evidence record',
          companyName: typeof item.companyName === 'string' ? item.companyName.slice(0, 160) : 'PolicyWatcher',
          status: reviewStates.has(item.status as ReviewStatus) ? item.status as ReviewStatus : 'unreviewed' as const,
          addedAt: migratedCollectionDate(item.addedAt),
        }];
      }).slice(0, 12)
    : [];
  const watchlist = [...new Set(stringArray(legacy.watchlist, CITIZEN_MAX_SERVICES))];
  const citizen = parseCitizenPreferences(JSON.stringify(legacy.citizen)) ?? {
    ...emptyCitizenPreferences(),
    followed: watchlist.map(serviceId => ({ serviceId, name: serviceId, slug: serviceId, plan: '' })),
  };
  return {
    version: 3,
    citizen,
    locale: legacy.locale === 'en' ? 'en' : 'it',
    watchlist,
    collection,
    explainerDismissed: legacy.version === 2 || legacy.version === 3 ? Boolean(legacy.explainerDismissed) : Boolean(legacy.onboardingSeen),
    seenEventIds: stringArray(legacy.seenEventIds, 250),
  };
}

export async function readWithFallback<T>(read: () => Promise<string | null>, fallback: T): Promise<T> {
  try {
    const raw = await read();
    return raw ? JSON.parse(raw) as T : fallback;
  } catch {
    return fallback;
  }
}
