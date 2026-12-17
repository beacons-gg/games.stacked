import { describe, expect, it } from 'vitest';
import { CACHES, cacheProblems } from '../scripts/world/caches';
import { card, type CacheSpot } from '../scripts/world/caches/spot';

const spot = (id: string, lat: number, lng: number, rank: CacheSpot['card']['rank'] = 2): CacheSpot => ({ id, name: id, location: { lat, lng }, card: card(rank, 'spades', 'neon') });

describe('the cache list', () => {
  it('can be placed as it is', () => {
    expect(cacheProblems(CACHES)).toEqual([]);
  });
});

describe('cacheProblems', () => {
  it('flags two caches one spot can claim', () => {
    // 0.05° of latitude is about 3.5 miles: both are within 3 miles of the midpoint.
    expect(cacheProblems([spot('a', 47.6, -122.3), spot('b', 47.65, -122.3)])).toEqual([expect.stringMatching(/^a and b: .* apart/)]);
  });

  it('flags a card the app would not show', () => {
    const glass = { ...spot('a', 10, 10), card: { kind: 'card' as const, rank: 2 as const, suit: 'spades' as const, variant: 'glass' } };
    expect(cacheProblems([glass])).toEqual(['a: not a card the app shows']);
  });

  it('flags a repeated id, a bad id, an impossible place and a 7', () => {
    const problems = cacheProblems([spot('a', 10, 10), spot('a', 20, 20), spot('Not ok', 30, 30), spot('b', 95, 10), spot('c', 40, 40, 7)]);
    expect(problems).toEqual([
      'a: id used twice',
      "Not ok: id isn't lowercase-with-dashes",
      'b: no such place (95, 10)',
      'c: 7s are kept for challenge rewards',
    ]);
  });
});
