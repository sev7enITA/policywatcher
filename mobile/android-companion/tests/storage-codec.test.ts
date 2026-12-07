import { describe, expect, it } from 'vitest';
import { migratePreferences, readWithFallback } from '../src/domain/storageCodec';

describe('storage migration and fallback', () => {
  it('migrates v1 onboarding and clamps collection data', () => {
    const migrated = migratePreferences({
      version: 1,
      locale: 'en',
      onboardingSeen: true,
      watchlist: ['company_1', 123],
      collection: [{ changeId: 'local-id', title: 'Title', companyName: 'Company', status: 'unknown' }],
    });
    expect(migrated.version).toBe(3);
    expect(migrated.locale).toBe('en');
    expect(migrated.explainerDismissed).toBe(true);
    expect(migrated.watchlist).toEqual(['company_1']);
    expect(migrated.collection[0]?.status).toBe('unreviewed');
  });

  it('returns safe defaults when storage throws or contains malformed JSON', async () => {
    await expect(readWithFallback(async () => { throw new Error('disk unavailable'); }, { safe: true })).resolves.toEqual({ safe: true });
    await expect(readWithFallback(async () => '{bad json', ['fallback'])).resolves.toEqual(['fallback']);
  });
});

it.each([
  [1, '2026-03-01T12:15:12.123Z', '2026-03-01T12:15:12.123Z'],
  [2, '2024-02-29T15:15:12+03:00', '2024-02-29T12:15:12.000Z'],
  [3, '2026-03-01T12:15:12Z', '2026-03-01T12:15:12.000Z'],
  [1, undefined, '1970-01-01T00:00:00.000Z'],
  [2, '2026-02-31T12:15:12Z', '1970-01-01T00:00:00.000Z'],
  [3, '20', '1970-01-01T00:00:00.000Z'],
  [3, 0, '1970-01-01T00:00:00.000Z'],
])('preserves the saved item and normalizes its known or missing date (v%s)', (version, addedAt, expected) => {
  const data = migratePreferences({ version, collection: [{ changeId: 'legacy-id', title: 'Saved', addedAt }] });
  expect(data.collection).toMatchObject([{ changeId: 'legacy-id', title: 'Saved', addedAt: expected }]);
  expect(migratePreferences(data).collection).toEqual(data.collection);
});
