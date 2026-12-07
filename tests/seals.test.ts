import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => mem.get(k) ?? null,
    setItem: async (k: string, v: string) => void mem.set(k, v),
    removeItem: async (k: string) => void mem.delete(k),
  },
}));

const { describeSeal, LAST_SEAL, sealFor } = await import('@/collection/seals');
const store = await import('@/storage/collection');
const saves = await import('@/storage/saves');
const daily = await import('@/storage/daily');

const foil7 = { rank: 7 as const, suit: 'hearts' as const, variant: 'foil' };
const copy = (n: number, over: { variant?: string; back?: string } = {}) => ({ unique: `t:${n}`, origin: 'device' as const, ...foil7, room: '', source: 'Test', minter: '', acquiredAt: n, ...over });
const holding = async (...cards: ReturnType<typeof copy>[]) => {
  await store.addDeviceCards(cards);
  return store.loadHoldings();
};

beforeEach(() => {
  mem.clear();
  store.resetCopiesCache();
});

describe('the seal on a card to pick', () => {
  it('is new when the player has it with no back, whatever other variants they have', async () => {
    const seal = sealFor(await holding(copy(1, { variant: 'neon' })), foil7);
    expect(seal.kind).toBe('new');
    expect(describeSeal(seal)).toBe('New to your collection.');
  });

  it('is a new back when they have it with others', async () => {
    const h = await holding(copy(1), copy(2, { back: 'back-deco' }));
    const seal = sealFor(h, { ...foil7, back: 'back-street' });
    expect(seal).toMatchObject({ kind: 'back', copies: 0 });
    expect(describeSeal(seal)).toBe('New back: you have it in Classic and Art Deco.');
  });

  it('counts the copies with the same back (a missing back is Classic)', async () => {
    const seal = sealFor(await holding(copy(1), copy(2, { back: 'back-classic' }), copy(3, { back: 'back-deco' })), foil7);
    expect(seal).toMatchObject({ kind: 'have', copies: 2 });
    expect(describeSeal(seal)).toBe('You have 2 with this back.');
  });

  it('says which copy earns a frame, all backs together', async () => {
    const seal = sealFor(await holding(...[1, 2, 3, 4].map((n) => copy(n))), { ...foil7, back: 'back-deco' });
    expect(seal).toMatchObject({ kind: 'frame', frame: { tier: 'silver', nth: 5 } });
    expect(describeSeal(seal)).toBe('New back: you have it in Classic. Earns the silver frame.');
  });

  it('promises no frame for a copy held before', async () => {
    await holding(...[1, 2, 3, 4].map((n) => copy(n)));
    await store.removeCard('t:4');
    expect(sealFor(await store.loadHoldings(), { ...foil7, unique: 't:4' }).kind).toBe('have');
    expect(sealFor(await store.loadHoldings(), { ...foil7, unique: 't:5' }).kind).toBe('frame');
  });
});

describe('the seals on cards just given', () => {
  it('say what each one added, in order', async () => {
    const given = [copy(1), copy(2), copy(3, { back: 'back-deco' })];
    await store.addDeviceCards(given);
    const seals = await store.loadGivenSeals(given);
    expect(seals.map((s) => [s.kind, s.copies])).toEqual([
      ['new', 1],
      ['have', 2],
      ['back', 1],
    ]);
    expect(seals.map(describeSeal)).toEqual(['New to your collection.', 'You have 2 with this back.', 'New back: you have it in Classic.']);
  });

  it('a pack’s seals are the same before and after it is opened', async () => {
    const seals = async () => {
      const p = await daily.todaysPack();
      return store.loadGivenSeals(p.cards.map((c) => ({ ...c.playing, variant: c.variant, back: c.back, unique: c.unique })));
    };
    const sealed = await seals();
    await daily.openTodaysPack();
    expect((await store.loadDeviceCards()).map((c) => c.unique)).toEqual((await daily.todaysPack()).cards.map((c) => c.unique));
    expect(await seals()).toEqual(sealed);
  });
});

it('the last copy', () => {
  expect(describeSeal(LAST_SEAL)).toBe('Your only one with this back.');
});

it('a bonus card is new only the first time it is offered', async () => {
  expect(await saves.noteOffer(['a', 'b'])).toEqual(['a', 'b']);
  expect(await saves.noteOffer(['b', 'c'])).toEqual(['c']);
});
