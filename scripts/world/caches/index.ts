import { CLAIM_RADIUS_M, distanceMeters, formatDistance, parseCardItem, type CacheDefinition } from '../../../src/world';
import { INTERNATIONAL_CACHES } from './international';
import type { CacheSpot } from './spot';
import { US_CACHES } from './us';

/**
 * Every card cache, as scripts/world/place-caches.ts places them. Adding a
 * cache needs no app update: players discover caches by position. Players claim
 * by GPS, within 3 miles.
 *
 * Each cache names its card. A placed cache keeps the card it was placed with,
 * so editing a placed one here changes nothing on the server.
 */
const CACHE_SUPPLY = 25;

export const CACHES: CacheDefinition[] = [...US_CACHES, ...INTERNATIONAL_CACHES].map((s) => ({ ...s, supply: CACHE_SUPPLY }));

/** Two caches closer than this can both be claimed from one place. */
const MIN_CACHE_SPACING_M = 2 * CLAIM_RADIUS_M;

/** What's wrong with a list of caches, as messages; empty when it can be placed. */
export function cacheProblems(spots: readonly CacheSpot[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const s of spots) {
    if (seen.has(s.id)) problems.push(`${s.id}: id used twice`);
    seen.add(s.id);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.id)) problems.push(`${s.id}: id isn't lowercase-with-dashes`);
    const { lat, lng } = s.location;
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) problems.push(`${s.id}: no such place (${lat}, ${lng})`);
    if (!parseCardItem({ ...s.card })) problems.push(`${s.id}: not a card the app shows`);
    if (s.card.rank === 7) problems.push(`${s.id}: 7s are kept for challenge rewards`);
  }
  for (let i = 0; i < spots.length; i++) {
    for (let j = i + 1; j < spots.length; j++) {
      const d = distanceMeters(spots[i].location, spots[j].location);
      if (d < MIN_CACHE_SPACING_M) problems.push(`${spots[i].id} and ${spots[j].id}: ${formatDistance(d, 'mi')} apart, so one spot claims both`);
    }
  }
  return problems;
}
