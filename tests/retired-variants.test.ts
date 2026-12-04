import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => mem.get(k) ?? null,
    setItem: async (k: string, v: string) => void mem.set(k, v),
    removeItem: async (k: string) => void mem.delete(k),
  },
}));

const { cardFromId, createRun, DEFAULT_GAME_DATA: data, RETIRED_VARIANTS, withKnownVariants } = await import('@/game');
const store = await import('@/storage/collection');
const { loadDeck } = await import('@/storage/deck');
const { loadRun } = await import('@/storage/saves');

const card = (n: number, variant: string) => ({ unique: `daily:t:${n}`, origin: 'device' as const, rank: 7 as const, suit: 'hearts' as const, variant, room: '', source: 'Daily Pack', minter: '', acquiredAt: n });

describe('a retired variant (Glass)', () => {
  beforeEach(() => mem.clear());

  it('is no longer in the game, and its id is kept out of use', () => {
    expect(RETIRED_VARIANTS).toContain('glass');
    expect(data.variants.some((v) => RETIRED_VARIANTS.includes(v.id))).toBe(false);
  });

  it('drops out of the collection as it loads, and the next write leaves it out', async () => {
    mem.set('stacked:device-cards', JSON.stringify([card(1, 'foil'), card(2, 'glass')]));
    expect((await store.loadDeviceCards()).map((c) => c.variant)).toEqual(['foil']);
    await store.addDeviceCards([card(3, 'neon')]);
    expect(JSON.parse(mem.get('stacked:device-cards')!).map((c: { variant: string }) => c.variant)).toEqual(['foil', 'neon']);
  });

  it('leaves the Arcade deck, so that card plays plain', async () => {
    mem.set('stacked:deck', JSON.stringify({ '7h': 'glass', '2s': 'foil' }));
    expect(await loadDeck()).toEqual({ '2s': 'foil' });
  });

  it('turns plain in a run saved before the update, which still scores', async () => {
    const run = createRun(data, 'old-save', 0, { personalVariants: { '2s': 'foil' } });
    const glassy = (c: ReturnType<typeof cardFromId>) => (c!.id === run.hand[0].id ? { ...c!, variant: 'glass' } : c!);
    const saved = { ...run, deckVariants: { ...run.deckVariants, [run.hand[0].id]: 'glass' }, hand: run.hand.map(glassy) };
    mem.set('stacked:run', JSON.stringify(saved));
    const loaded = (await loadRun())!;
    expect(loaded.deckVariants).toEqual(run.deckVariants);
    expect(loaded.hand[0]).toEqual(cardFromId(run.hand[0].id));
    expect(withKnownVariants(data, run)).toEqual(run);
  });
});
