/**
 * The World tab's search, as pure functions: when a panned map has moved far
 * enough from the last search to look again where it now is.
 */
import { DISCOVER_RADIUS_M } from './caches';
import { distanceMeters } from './geo';

/**
 * How far a panned map settles from the last search before the World looks
 * again around its centre: a fifth of the search radius, so a nudge doesn't
 * refetch but a look at the next town does.
 */
export const SEARCH_AGAIN_M = DISCOVER_RADIUS_M / 5;

/** The map's centre is far enough from the last search to search again there. */
export const movedFar = (searched: { lat: number; lng: number }, mapCenter: { lat: number; lng: number }) => distanceMeters(searched, mapCenter) > SEARCH_AGAIN_M;
