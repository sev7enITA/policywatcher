import { describe, expect, it } from 'vitest';
import { validateCachedFeed, validateFeed } from '../src/domain/changeEvent';

import { origin, id, validEnvelope } from './fixtures/public-feed';

describe('public feed validation', () => {
  it('accepts and normalizes a known safe envelope', () => {
    const result = validateFeed(validEnvelope(), origin);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.feed.events[0]?.screening.overallRisk).toBe('High');
  });

  it('fails the entire envelope closed when an event is untrusted', () => {
    const envelope = validEnvelope();
    envelope.events[0]!.links.evidence = 'https://attacker.example/evidence/' + id;
    expect(validateFeed(envelope, origin)).toEqual({ ok: false, reason: 'invalid-event' });
  });

  it('rejects count mismatches and unknown schema versions', () => {
    const badCount = validEnvelope();
    badCount.count = 4;
    expect(validateFeed(badCount, origin)).toEqual({ ok: false, reason: 'invalid-count' });
    const unknown = validEnvelope();
    unknown.schemaVersion = '9.0.0';
    expect(validateFeed(unknown, origin)).toEqual({ ok: false, reason: 'unsupported-envelope' });
  });

  it('revalidates device cache and rejects a tampered URL', () => {
    const result = validateFeed(validEnvelope(), origin);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(validateCachedFeed(result.feed, origin)?.events).toHaveLength(1);
    const tampered = structuredClone(result.feed);
    tampered.events[0]!.links.change = 'https://attacker.example/change/' + id;
    expect(validateCachedFeed(tampered, origin)).toBeNull();
  });
});
