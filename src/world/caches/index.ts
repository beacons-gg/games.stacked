/**
 * Card caches: real places holding a small supply of collectible cards. Each
 * cache is a Beacon room of type "cache" at its location, discovered by
 * position (so operators add caches without an app update). One card per
 * player, enforced by the server; the supply is the pool.
 *
 * Presence is NOT verified by Beacon (1.1.x has no presence or witness rule):
 * the app asks you to be within CLAIM_RADIUS_M (3 miles), or to scan the operator-signed
 * QR code posted at the spot. It's an honour system against honest clients.
 */
import type { Policy } from '@beaconsgg/protocol-types';
import type { CardItemBirth } from '../types';
import { parseCardItem, poolItems, type ChallengeRoomState, type RoomItem } from '../challenges/progress';
import { distanceMeters, miles } from '../geo';

export const CACHE_ROOM_TYPE = 'cache';
export const CACHE_POOL = 'cache';
/** How close counts as "at the cache" (metres): 3 miles, so it's about being in the area, not on the spot. */
export const CLAIM_RADIUS_M = miles(3);
/** How far around the player the World tab looks for caches (metres). */
export const DISCOVER_RADIUS_M = miles(25);
/** At most this much of a fix's reported inaccuracy is forgiven. */
const MAX_ACCURACY_ALLOWANCE_M = 50;

/** Operator-side: what a cache is when it is placed (see scripts/world/place-caches.ts). */
export interface CacheDefinition {
  /** Stable id for the operator's records; the room's own id is a fresh ULID. */
  id: string;
  name: string;
  location: { lat: number; lng: number };
  card: CardItemBirth;
  supply: number;
}

/** Anyone may collect once (server-enforced); the pool is the supply. */
export function cachePolicy(): Policy {
  return {
    type: CACHE_ROOM_TYPE,
    ops: { collect: { role: 'public' }, list: { role: 'public' } },
    grant: { op: 'collect', from: CACHE_POOL, count: 1 },
  } as Policy;
}

export interface CacheView {
  /** The room id, `unique@host`. */
  id: string;
  name: string;
  location: { lat: number; lng: number };
  card: CardItemBirth | null;
  supply: number;
  left: number;
  /** The card this player took from it, if any. */
  mine: RoomItem | null;
}

/** Pure view of a cache room for a player. */
export function summarizeCache(
  room: { id: string; name?: string; location: { lat: number; lng: number }; state: Record<string, unknown> },
  myDid: string | null,
): CacheView {
  const state = room.state as ChallengeRoomState;
  const items = poolItems(state, CACHE_POOL);
  const granted = myDid ? (state.granted?.[myDid]?.[CACHE_POOL] ?? []) : [];
  const card = items.map((i) => parseCardItem(i.birth)).find((c) => c) ?? null;
  return {
    id: room.id,
    name: room.name?.trim() || 'Card cache',
    location: room.location,
    card,
    supply: items.length,
    left: items.filter((i) => !i.owner).length,
    mine: myDid ? (items.find((i) => i.owner === myDid || granted.includes(i.unique)) ?? null) : null,
  };
}

/** Whether a position is close enough to claim, allowing for some GPS inaccuracy. */
export function withinReach(position: { lat: number; lng: number; accuracy?: number | null }, cache: { lat: number; lng: number }): boolean {
  const allowance = Math.min(position.accuracy ?? 0, MAX_ACCURACY_ALLOWANCE_M);
  return distanceMeters(position, cache) <= CLAIM_RADIUS_M + allowance;
}

/**
 * The QR posted at a cache: `stacked://cache?room=<id>&m=<minter did>&sig=<sig>`.
 * The operator signs the room id, so only someone who saw the code can show it
 * (it never appears in public room state). Checked by the app, not the server.
 */
export const CACHE_QR_KIND = 'cache-qr';

export interface CacheQr {
  room: string;
  minter: string;
  sig: string;
}

// Hand-rolled query string: React Native's URLSearchParams is incomplete.
export function formatCacheQr(qr: CacheQr): string {
  const e = encodeURIComponent;
  return `stacked://cache?room=${e(qr.room)}&m=${e(qr.minter)}&sig=${e(qr.sig)}`;
}

export function parseCacheQr(text: string): CacheQr | null {
  const m = /^stacked:\/\/cache\?(.+)$/.exec(text.trim());
  if (!m) return null;
  const q: Record<string, string> = {};
  for (const part of m[1].split('&')) {
    const [k, v = ''] = part.split('=');
    try {
      q[k] = decodeURIComponent(v);
    } catch {
      return null;
    }
  }
  return q.room && q.m && q.sig ? { room: q.room, minter: q.m, sig: q.sig } : null;
}
