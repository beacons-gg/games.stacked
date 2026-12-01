/**
 * Card stacks against a real local Beacon server. Skipped unless BEACON_TEST_SERVER is set
 * (see challenge.integration.test.ts).
 */
import { createWallet } from '@beaconsgg/identity';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

describe.skipIf(!SERVER)('card stacks against a live Beacon server', async () => {
  const stacks = await import('../stacks');
  const { getBeacon, originForRoom } = await import('../client');
  const store = await import('@/storage/collection');
  const { stackCell, STACK_CAPACITY } = await import('@/world');
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  /** The stack's reactions as the server stores them. */
  const reactions = async (id: string) => {
    const { client, servers } = await getBeacon();
    const room = await client.resolveRoom(originForRoom(servers, id)!, id);
    return ((room!.state as { reactions?: { by: string; at: number }[] }).reactions ?? []).map((r) => r.by);
  };

  // Somewhere quiet, so other runs' stacks don't share the cell.
  const spot = { lat: 52.31 + Math.random() * 0.02, lng: 4.71 + Math.random() * 0.02 };
  const alex = createWallet();
  const jen = createWallet();
  const sam = createWallet();
  const deviceCard = (n: number) => ({
    unique: `daily:test:${n}`,
    origin: 'device' as const,
    rank: (2 + (n % 13)) as never,
    suit: 'spades' as const,
    variant: 'foil',
    room: '',
    source: 'Daily Pack, 2026-11-27',
    minter: '',
    acquiredAt: n,
  });

  beforeEach(() => mem.clear());

  it('drops into one stack per cell, takes, races, re-drops, and closes when empty', async () => {
    await store.addDeviceCards([deviceCard(1), deviceCard(2)]);
    const first = await stacks.dropCard(alex, spot, deviceCard(1));
    expect(first.placed).toBe(true);
    const second = await stacks.dropCard(alex, { lat: spot.lat + 0.0001, lng: spot.lng }, deviceCard(2));
    // The same cell gets the same stack (unless the nudge crossed a cell edge).
    if (stackCell({ lat: spot.lat + 0.0001, lng: spot.lng }) === stackCell(spot)) expect(second).toMatchObject({ stackId: first.stackId, placed: false });
    expect(await store.loadDeviceCards()).toEqual([]); // both left the phone

    const near = await stacks.discoverStacks(spot, jen.account.did, 2000);
    const stack = near.find((j) => j.id === first.stackId)!;
    expect(stack.cards).toHaveLength(second.placed ? 1 : 2);
    expect(stack.cards[0].minter).toBe(alex.account.did);

    await stacks.announcePlaying(jen, stack.id, stack.cards.map((c) => c.unique));
    expect((await stacks.readStack(stack.id, alex.account.did))!.playing).toBe(1);

    const target = stack.cards[0].unique;
    expect(await stacks.stackItems(stack.id)).toContain(first.item);
    const won = await stacks.takeCard(jen, stack.id, target);
    // Alex's phone can see the card is gone (src/storage/shares.ts).
    expect(await stacks.stackItems(stack.id)).not.toContain(target);
    expect(won).toMatchObject({ origin: 'stack', rank: 3, suit: 'spades', variant: 'foil', minter: alex.account.did });
    await expect(stacks.takeCard(sam, stack.id, target)).rejects.toThrow(/took that card first|empty now/);

    // Jen drops the card she won somewhere else; it keeps alex's signature.
    const far = { lat: spot.lat + 0.05, lng: spot.lng };
    const again = await stacks.dropCard(jen, far, (await store.loadStackCards())[0]);
    const there = await stacks.readStack(again.stackId, null);
    expect(there!.cards.map((c) => [c.unique, c.minter])).toContainEqual([target, alex.account.did]);
    expect(await store.loadStackCards()).toEqual([]);

    // Taking the last card closes a stack.
    for (const c of there!.cards) await stacks.takeCard(sam, again.stackId, c.unique);
    expect(await stacks.readStack(again.stackId, null)).toBeNull();
    expect(await stacks.stackItems(again.stackId)).toBeNull();
    expect(STACK_CAPACITY).toBe(52);
  });

  it('playing reactions expire with the stack’s ttl, and a repeat refreshes instead of piling up', async () => {
    await store.addDeviceCards([deviceCard(4)]);
    const where = { lat: spot.lat + 0.03, lng: spot.lng - 0.03 };
    const { stackId } = await stacks.dropCard(alex, where, deviceCard(4), 2);
    const cards = (await stacks.readStack(stackId, null))!.cards.map((c) => c.unique);

    await stacks.announcePlaying(jen, stackId, cards);
    await sleep(1100);
    await stacks.announcePlaying(jen, stackId, cards); // a second attempt: refreshed, not added
    expect(await reactions(stackId)).toEqual([jen.account.did]);
    expect((await stacks.readStack(stackId, alex.account.did))!.playing).toBe(1);

    await sleep(2500);
    // Expired: the app leaves it out at once, and the next reaction prunes it from the room.
    expect((await stacks.readStack(stackId, alex.account.did))!.playing).toBe(0);
    await stacks.announcePlaying(sam, stackId, cards);
    expect(await reactions(stackId)).toEqual([sam.account.did]);
  }, 20_000);

  it('a card keeps its back: dropped Art Deco, taken Art Deco', async () => {
    const deco = { ...deviceCard(3), back: 'back-deco' };
    await store.addDeviceCards([deco]);
    const where = { lat: spot.lat - 0.03, lng: spot.lng };
    const dropped = await stacks.dropCard(alex, where, deco);
    const there = await stacks.readStack(dropped.stackId, null);
    const card = there!.cards.find((c) => c.card.back === 'back-deco')!;
    expect(card).toBeDefined();
    const won = await stacks.takeCard(jen, dropped.stackId, card.unique);
    expect(won.back).toBe('back-deco');
  });
});
