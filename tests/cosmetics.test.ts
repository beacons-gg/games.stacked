import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => mem.get(k) ?? null,
    setItem: async (k: string, v: string) => void mem.set(k, v),
    removeItem: async (k: string) => void mem.delete(k),
  },
}));

const { frameFor, nextFrame, COSMETICS } = await import('@/cosmetics/catalog');
const store = await import('@/storage/collection');
const cosmetics = await import('@/storage/cosmetics');

const copy = (n: number) => ({ unique: `daily:t:${n}:0`, origin: 'device' as const, rank: 7 as const, suit: 'hearts' as const, variant: 'foil', room: '', source: 'Daily Pack', minter: '', acquiredAt: n });

describe('milestone frames', () => {
  beforeEach(() => {
    mem.clear();
    store.resetCopiesCache();
  });

  it('silver at 5 copies ever, gold at 10', () => {
    expect([0, 4, 5, 9, 10, 50].map(frameFor)).toEqual([null, null, 'silver', 'silver', 'gold', 'gold']);
    expect(nextFrame(3)).toEqual({ tier: 'silver', copies: 5 });
    expect(nextFrame(7)).toEqual({ tier: 'gold', copies: 10 });
    expect(nextFrame(10)).toBeNull();
  });

  it('dropping copies never lowers the count, and re-reading never double counts', async () => {
    await store.addDeviceCards(Array.from({ length: 10 }, (_, i) => copy(i)));
    await store.loadAllCards();
    await store.loadAllCards();
    const key = { rank: 7 as const, suit: 'hearts' as const, variant: 'foil' };
    expect(store.copiesEverOf(await store.loadCopiesEver(), key)).toBe(10);
    for (let i = 0; i < 9; i++) await store.removeCard(copy(i).unique);
    await store.loadAllCards();
    expect((await store.loadDeviceCards()).length).toBe(1);
    expect(store.copiesEverOf(await store.loadCopiesEver(), key)).toBe(10);
  });
});

describe('cosmetics', () => {
  beforeEach(() => {
    mem.clear();
    store.resetCopiesCache();
  });

  it('every cosmetic says where it comes from, so a store only adds sources', () => {
    for (const c of COSMETICS) expect(c.sources.length).toBeGreaterThan(0);
  });

  it('the first drop earns an Art Deco copy of that card, once', async () => {
    const gift = await cosmetics.giftFirstDrop({ rank: 7, suit: 'hearts', variant: 'foil' });
    expect(gift).toMatchObject({ rank: 7, suit: 'hearts', variant: 'foil', back: 'back-deco', origin: 'device' });
    expect(await cosmetics.giftFirstDrop({ rank: 9, suit: 'clubs', variant: 'neon' })).toBeNull();
    expect((await store.loadDeviceCards()).filter((c) => c.back === 'back-deco')).toHaveLength(1);
  });

  it('players who unlocked the old Art Deco back get the gift once, on their oldest card', async () => {
    expect(await cosmetics.giftLegacyDeco()).toBeNull(); // never unlocked it
    mem.set('stacked:cosmetics', JSON.stringify(['back-deco']));
    expect(await cosmetics.giftLegacyDeco()).toBeNull(); // no cards yet: wait
    await store.addDeviceCards([copy(5), { ...copy(1), unique: 'old', rank: 3 as never }]);
    expect(await cosmetics.giftLegacyDeco()).toMatchObject({ rank: 3, back: 'back-deco' });
    expect(await cosmetics.giftLegacyDeco()).toBeNull();
  });
});
