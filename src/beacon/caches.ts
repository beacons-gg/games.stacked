import { registryOf, serversForCells } from '@beaconsgg/client-sdk';
import { cellsWithinRadius } from '@beaconsgg/geo';
import { signItemProvenance, verifyItemProvenance, walletMinter, type Wallet } from '@beaconsgg/identity';
import type { Room } from '@beaconsgg/protocol-types';
import { loadCacheRooms, rememberCacheRoom, storeOwnedCards, type OwnedCard } from '@/storage/collection';
import {
  CACHE_POOL,
  CACHE_QR_KIND,
  CACHE_ROOM_TYPE,
  DISCOVER_RADIUS_M,
  distanceMeters,
  poolItems,
  summarizeCache,
  type CacheQr,
  type CacheView,
  type ChallengeRoomState,
  type RoomItem,
} from '@/world';
import { getBeacon, originForRoom, subscribeRoomById } from './client';
import { isTrustedMinter, isTrustedReward, isTrustedRoom, ownedFrom, placerOf, SessionExpiredError } from './trust';

/**
 * Card caches on Beacon: discovered by position, read, and collected from.
 * Only rooms signed by a trusted operator count (see trust.ts).
 */

export interface NearbyCache extends CacheView {
  /** Metres from the point searched around. */
  distance: number;
}

async function readCacheRoom(id: string): Promise<Room | null> {
  const { client, servers } = await getBeacon();
  const origin = originForRoom(servers, id);
  if (!origin) return null;
  const room = await client.resolveRoom(origin, id);
  return room && room.type === CACHE_ROOM_TYPE && isTrustedRoom(room) ? room : null;
}

export async function readCache(id: string, myDid: string | null): Promise<CacheView | null> {
  const room = await readCacheRoom(id);
  return room ? summarizeCache(room, myDid) : null;
}

/**
 * Caches within `radiusM` of a point, nearest first. Discovery is anonymous
 * and sends map cells, never the player's position.
 */
export async function discoverCaches(center: { lat: number; lng: number }, myDid: string | null, radiusM = DISCOVER_RADIUS_M): Promise<NearbyCache[]> {
  const { client, servers } = await getBeacon();
  const cells = cellsWithinRadius(center, radiusM, { maxCells: 64 });
  const origins = serversForCells(registryOf(servers), cells);
  const found = await Promise.allSettled(origins.map((o) => client.discoverCells(o, cells, { rooms: [CACHE_ROOM_TYPE], scouts: false })));
  const summaries = new Map<string, { id: string; location: { lat: number; lng: number }; mintedBy?: { id: string } }>();
  for (const r of found) if (r.status === 'fulfilled') for (const room of r.value.rooms) summaries.set(room.id, room);
  const near = [...summaries.values()].filter((s) => distanceMeters(center, s.location) <= radiusM && isTrustedMinter(s.mintedBy?.id));
  const views = await Promise.allSettled(near.map((s) => readCache(s.id, myDid)));
  return views
    .flatMap((v) => (v.status === 'fulfilled' && v.value ? [{ ...v.value, distance: distanceMeters(center, v.value.location) }] : []))
    .sort((a, b) => a.distance - b.distance);
}

/**
 * Take this player's card from a cache (one per player, server-enforced).
 * An empty grant may mean an earlier claim's reply was lost, so it then looks
 * for a card this player already holds there.
 */
export async function collectCache(id: string, wallet: Wallet): Promise<OwnedCard[]> {
  const { client, servers } = await getBeacon();
  const origin = originForRoom(servers, id);
  if (!origin) throw new Error('This cache’s server isn’t in your list.');
  const room = await readCacheRoom(id);
  if (!room) throw new Error('This cache is gone or isn’t an official STACKED cache.');
  const name = summarizeCache(room, null).name;
  const result = await client.sendOp(origin, wallet, id, 'collect', {});
  if (!result.ok) {
    if (result.error === 'badsig') throw new SessionExpiredError('Your session expired. Unlock your identity again to continue.');
    throw new Error(`The server refused the claim (${result.error}).`);
  }
  await rememberCacheRoom(id);
  const granted = ((result.result as { granted?: RoomItem[] } | undefined)?.granted ?? []) as RoomItem[];
  let cards = granted.filter((g) => isTrustedReward(g, placerOf(room))).flatMap((g) => ownedFrom(g, id, name) ?? []);
  if (!cards.length) cards = await ownedIn(id, wallet.account.did);
  return storeOwnedCards(wallet.account.did, cards).then(() => cards);
}

/** This player's cards in one cache room (for restore and lost replies). */
async function ownedIn(id: string, did: string): Promise<OwnedCard[]> {
  const room = await readCacheRoom(id);
  if (!room) return [];
  const name = summarizeCache(room, null).name;
  return poolItems(room.state as ChallengeRoomState, CACHE_POOL)
    .filter((i) => i.owner === did && isTrustedReward(i, placerOf(room)))
    .flatMap((i) => ownedFrom(i, id, name) ?? []);
}

/** Cards this player holds in every cache this device has claimed from. */
export async function cacheCardsFor(did: string): Promise<OwnedCard[]> {
  const rooms = await loadCacheRooms();
  const found = await Promise.allSettled(rooms.map((id) => ownedIn(id, did)));
  return found.flatMap((f) => (f.status === 'fulfilled' ? f.value : []));
}

/** Live updates for one cache (someone claimed a card): calls onChange on every delta and reconnect. */
export const subscribeCache = (id: string, onChange: () => void) => subscribeRoomById(id, onChange, 'cache');

/** Operator side: sign the QR code posted at a cache. */
export function signCacheQr(roomId: string, operator: Wallet): CacheQr {
  const mintedBy = signItemProvenance({ unique: roomId, birth: { kind: CACHE_QR_KIND } }, walletMinter(operator));
  return { room: roomId, minter: mintedBy.id, sig: mintedBy.sig };
}

/** A scanned QR is valid for this cache if a trusted operator signed this room id. */
export function verifyCacheQr(qr: CacheQr, roomId: string, roomPlacer?: string): boolean {
  if (qr.room !== roomId || !isTrustedMinter(qr.minter, roomPlacer)) return false;
  return verifyItemProvenance({ unique: qr.room, birth: { kind: CACHE_QR_KIND } }, { id: qr.minter, sig: qr.sig });
}
