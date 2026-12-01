/**
 * Card caches against a real local Beacon server. Skipped unless BEACON_TEST_SERVER is set
 * (see challenge.integration.test.ts).
 */
import { createWallet, signRoomProvenance, walletMinter } from '@beaconsgg/identity';
import { ulid } from 'ulid';
import { describe, expect, it, vi } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => mem.get(k) ?? null,
    setItem: async (k: string, v: string) => void mem.set(k, v),
    removeItem: async (k: string) => void mem.delete(k),
  },
}));

const SERVER = process.env.BEACON_TEST_SERVER;
if (SERVER && !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(SERVER)) throw new Error(`BEACON_TEST_SERVER must be local, not ${SERVER}`);
if (SERVER) process.env.EXPO_PUBLIC_BEACON_SERVERS = SERVER;

describe.skipIf(!SERVER)('card caches against a live Beacon server', async () => {
  const { CACHE_ROOM_TYPE, cachePolicy, formatCacheQr, parseCacheQr, withinReach } = await import('@/world');
  const { getBeacon } = await import('../client');
  const { mintCards } = await import('../placement');
  const caches = await import('../caches');
  const { loadCollection } = await import('@/storage/collection');

  // Somewhere quiet, so other test runs' caches don't crowd the result.
  const spot = { lat: 52.30 + Math.random() * 0.01, lng: 4.70 + Math.random() * 0.01 };
  const operator = createWallet();
  const player = createWallet();
  const rival = createWallet();

  it('is discovered nearby, gives one card per player, and verifies its QR code', async () => {
    const { client, servers } = await getBeacon();
    const unique = ulid();
    const policy = cachePolicy();
    const placed = await client.placeRoom(servers[0].origin, operator, {
      type: CACHE_ROOM_TYPE,
      unique,
      mintedBy: signRoomProvenance({ unique, kind: CACHE_ROOM_TYPE, policy }, walletMinter(operator)),
      location: spot,
      policy,
      name: 'Test cache',
      initialRewards: mintCards(operator, { kind: 'card', rank: 10, suit: 'clubs', variant: 'neon' }, 2),
    });
    expect(placed.ok).toBe(true);
    const id = placed.id!;

    const near = await caches.discoverCaches(spot, player.account.did, 500);
    const found = near.find((c) => c.id === id);
    expect(found).toMatchObject({ name: 'Test cache', left: 2, supply: 2, mine: null });
    expect(found!.distance).toBeLessThan(1);
    expect(withinReach({ ...spot, accuracy: 10 }, found!.location)).toBe(true);
    expect(withinReach({ lat: spot.lat + 0.03, lng: spot.lng, accuracy: 10 }, found!.location)).toBe(true); // ~2 miles
    expect(withinReach({ lat: spot.lat + 0.06, lng: spot.lng, accuracy: 10 }, found!.location)).toBe(false); // ~4 miles

    const got = await caches.collectCache(id, player);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ rank: 10, suit: 'clubs', variant: 'neon', room: id, source: 'Test cache' });
    // One per player: a second claim grants nothing new, but still reports the card already held.
    expect((await caches.collectCache(id, player)).map((c) => c.unique)).toEqual([got[0].unique]);
    expect((await caches.readCache(id, player.account.did))?.left).toBe(1);
    // Watching the cache: another player's claim arrives live.
    let changes = 0;
    const stop = await caches.subscribeCache(id, () => changes++);
    await new Promise((r) => setTimeout(r, 300));
    await caches.collectCache(id, rival);
    for (let i = 0; i < 30 && changes === 0; i++) await new Promise((r) => setTimeout(r, 100));
    stop();
    expect(changes).toBeGreaterThan(0);
    expect((await caches.readCache(id, player.account.did))?.left).toBe(0);

    // Restore on a fresh device finds the card through the remembered cache room.
    mem.delete('stacked:collection');
    expect((await caches.cacheCardsFor(player.account.did)).map((c) => c.unique)).toEqual([got[0].unique]);
    expect(await loadCollection()).toEqual([]);

    // The posted QR: signed by the operator for this room only.
    const qr = parseCacheQr(formatCacheQr(caches.signCacheQr(id, operator)))!;
    expect(caches.verifyCacheQr(qr, id)).toBe(true);
    expect(caches.verifyCacheQr(qr, `${ulid()}@${new URL(SERVER!).host}`)).toBe(false);
    expect(caches.verifyCacheQr({ ...qr, sig: qr.sig.slice(0, -4) + 'AAAA' }, id)).toBe(false);
  });
});
