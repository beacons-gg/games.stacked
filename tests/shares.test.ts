import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => mem.get(k) ?? null,
    setItem: async (k: string, v: string) => void mem.set(k, v),
    removeItem: async (k: string) => void mem.delete(k),
  },
}));

const { recordDrop, checkShares, loadShares, markSharesSeen, resetSharesCache } = await import('@/storage/shares');
const { addStackCard, loadAllCards, resetCopiesCache } = await import('@/storage/collection');
const { groupCollection } = await import('@/collection/deck');
const { DEFAULT_GAME_DATA: data } = await import('@/game');

const T = Date.parse('2026-11-28T10:00:00Z');
const card = { rank: 7 as const, suit: 'hearts' as const, variant: 'foil' };

describe('sharing rewards', () => {
  beforeEach(() => {
    mem.clear();
    resetSharesCache();
    resetCopiesCache();
  });

  it('gives one mystery card per card dropped, never twice for the same card', async () => {
    const m = await recordDrop('item-1', 'stack-a', card, T);
    expect(m.mystery?.unique).toBe('mystery:item-1');
    expect(await recordDrop('item-1', 'stack-b', card, T + 1)).toEqual({ mystery: null, dealerGiven: false });
    expect((await loadAllCards()).filter((c) => c.unique.startsWith('mystery:'))).toHaveLength(1);
    expect((await loadShares())[0]).toMatchObject({ stackId: 'stack-b', status: 'waiting' });
  });

  it('mystery and Dealer cards cannot be dropped', async () => {
    await recordDrop('item-1', 'stack-a', card, T);
    await checkShares(async () => null, { now: T + 10, force: true });
    for (const e of groupCollection(data, await loadAllCards())) expect(e.droppable).toHaveLength(0);
  });

  it('a Dealer-back card can never be dropped, even one that came from a stack', async () => {
    await addStackCard({ unique: 'item-9', origin: 'stack', ...card, back: 'back-dealer', room: 'stack-z', source: 'A card stack', minter: 'did:key:other', acquiredAt: T });
    const [entry] = groupCollection(data, await loadAllCards());
    expect(entry.back).toBe('back-dealer');
    expect(entry.droppable).toHaveLength(0);
  });

  it('a card gone from its stack earns a Dealer copy once', async () => {
    await recordDrop('item-1', 'stack-a', card, T);
    await recordDrop('item-2', 'stack-a', { ...card, rank: 8 }, T);
    expect(await checkShares(async () => ['item-1', 'item-2'], { now: T + 1, force: true })).toEqual([]);
    const won = await checkShares(async () => ['item-2'], { now: T + 2, force: true });
    expect(won.map((s) => s.item)).toEqual(['item-1']);
    const dealer = (await loadAllCards()).filter((c) => c.back === 'back-dealer');
    expect(dealer.map((c) => `${c.rank}${c.suit} ${c.variant}`)).toEqual(['7hearts foil']);
    // Checking again changes nothing.
    expect(await checkShares(async () => ['item-2'], { now: T + 3, force: true })).toEqual([]);
    await markSharesSeen();
    expect((await loadShares()).find((s) => s.item === 'item-1')?.seen).toBe(true);
  });

  it('a closed stack means its cards were won; an unreadable one waits', async () => {
    await recordDrop('item-1', 'stack-a', card, T);
    expect(await checkShares(async () => undefined, { now: T + 1, force: true })).toEqual([]);
    expect((await checkShares(async () => null, { now: T + 2, force: true })).map((s) => s.item)).toEqual(['item-1']);
  });

  it('a card the player took back earns nothing', async () => {
    await recordDrop('item-1', 'stack-a', card, T);
    await addStackCard({ unique: 'item-1', origin: 'stack', ...card, room: 'stack-a', source: 'A card stack', minter: 'did:key:me', acquiredAt: T + 1 });
    expect(await checkShares(async () => [], { now: T + 2, force: true })).toEqual([]);
    expect((await loadShares())[0].status).toBe('back');
    expect((await loadAllCards()).some((c) => c.back === 'back-dealer')).toBe(false);
  });

  it('a card won by someone else that comes back from another stack still earns the Dealer copy', async () => {
    await recordDrop('item-1', 'stack-a', card, T);
    await addStackCard({ unique: 'item-1', origin: 'stack', ...card, room: 'stack-b', source: 'A card stack', minter: 'did:key:me', acquiredAt: T + 1 });
    expect((await checkShares(async () => [], { now: T + 2, force: true })).map((s) => s.item)).toEqual(['item-1']);
  });

  it('a won card dropped again: no second mystery card or Dealer copy, and no NEW', async () => {
    await recordDrop('item-1', 'stack-a', card, T);
    await checkShares(async () => null, { now: T + 1, force: true });
    expect(await recordDrop('item-1', 'stack-c', card, T + 2)).toEqual({ mystery: null, dealerGiven: true });
    expect(await checkShares(async () => null, { now: T + 3, force: true })).toEqual([]);
    expect((await loadShares())[0]).toMatchObject({ status: 'won', seen: true });
    expect((await loadAllCards()).filter((c) => c.back === 'back-dealer')).toHaveLength(1);
  });

  it('reads the stacks read longest ago first, so every stack gets a turn', async () => {
    for (let i = 0; i < 12; i++) await recordDrop(`item-${i}`, `stack-${i}`, card, T + i);
    const seen: string[] = [];
    const read = async (id: string) => (seen.push(id), [`item-${id.slice(6)}`]);
    await checkShares(read, { now: T + 100, force: true });
    await checkShares(read, { now: T + 200, force: true });
    expect(new Set(seen).size).toBe(12);
  });

  it('a check finishing late keeps a drop made meanwhile', async () => {
    await recordDrop('item-1', 'stack-a', card, T);
    let release!: () => void;
    const slow = new Promise<void>((r) => (release = r));
    const checking = checkShares(async () => (await slow, null), { now: T + 1, force: true });
    await recordDrop('item-2', 'stack-b', card, T + 2);
    release();
    await checking;
    expect((await loadShares()).map((s) => s.item).sort()).toEqual(['item-1', 'item-2']);
  });

  it('only checks every few minutes unless forced', async () => {
    await recordDrop('item-1', 'stack-a', card, T);
    const read = vi.fn(async () => ['item-1']);
    await checkShares(read, { now: T });
    await checkShares(read, { now: T + 60_000 });
    expect(read).toHaveBeenCalledTimes(1);
  });
});
