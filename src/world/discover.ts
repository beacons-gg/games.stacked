/**
 * Discover's list, as pure functions: everything near a point (raids,
 * stacks, caches) in one list, nearest first, and when a panned map has
 * moved far enough from the last search to look again where it now is.
 */
import { DISCOVER_RADIUS_M } from './caches';
import { distanceMeters } from './geo';

/** Something found around a point, with how far it is from it. */
interface Spot {
  distance: number;
}

export type NearbyKind = 'raid' | 'stack' | 'cache';

export type NearbyEntry<R extends Spot, S extends Spot, C extends Spot> =
  | { kind: 'raid'; distance: number; item: R }
  | { kind: 'stack'; distance: number; item: S }
  | { kind: 'cache'; distance: number; item: C };

/** Raids, stacks and caches in one list, nearest first (a raid first when it's as near: it won't wait). */
export function nearbyFeed<R extends Spot, S extends Spot, C extends Spot>(raids: readonly R[], stacks: readonly S[], caches: readonly C[]): NearbyEntry<R, S, C>[] {
  const order: Record<NearbyKind, number> = { raid: 0, stack: 1, cache: 2 };
  return [
    ...raids.map((item) => ({ kind: 'raid' as const, distance: item.distance, item })),
    ...stacks.map((item) => ({ kind: 'stack' as const, distance: item.distance, item })),
    ...caches.map((item) => ({ kind: 'cache' as const, distance: item.distance, item })),
  ].sort((a, b) => a.distance - b.distance || order[a.kind] - order[b.kind]);
}

/**
 * How far a panned map settles from the last search before Discover looks
 * again around its centre: a fifth of the search radius, so a nudge doesn't
 * refetch but a look at the next town does.
 */
export const SEARCH_AGAIN_M = DISCOVER_RADIUS_M / 5;

/** The map's centre is far enough from the last search to search again there. */
export const movedFar = (searched: { lat: number; lng: number }, mapCenter: { lat: number; lng: number }) => distanceMeters(searched, mapCenter) > SEARCH_AGAIN_M;
