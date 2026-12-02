import { backProgress, flatView, setTotals, variantCells } from '@/collection/browse';
import { countSpares, groupCollection, swapCopy } from '@/collection/deck';
import { DEFAULT_GAME_DATA as data } from '@/game';
import type { OwnedCard } from '@/storage/collection';
import { describe, expect, it } from 'vitest';

let n = 0;
const own = (rank: OwnedCard['rank'], suit: OwnedCard['suit'], variant: string, extra: Partial<OwnedCard> = {}): OwnedCard => ({
  unique: `u${++n}`,
  origin: 'device',
  rank,
  suit,
  variant,
  room: '',
  source: 'Test',
  minter: 'm',
  acquiredAt: n,
  ...extra,
});

describe('collection views', () => {
  const entries = groupCollection(data, [
    own(7, 'hearts', 'foil'),
    own(7, 'hearts', 'foil'),
    own(7, 'hearts', 'foil', { back: 'back-deco' }),
    own(2, 'spades', 'foil'),
    own(9, 'clubs', 'neon', { origin: 'world' }),
    own(9, 'clubs', 'neon', { origin: 'world' }),
  ]);

  it('lists newest finds first, by their latest copy', () => {
    expect(flatView(entries, 'newest', null).map((e) => `${e.card}:${e.back}`)).toEqual(['9c:back-classic', '2s:back-classic', '7h:back-deco', '7h:back-classic']);
  });

  it('lists only cards with spares (World copies can’t be dropped)', () => {
    expect(flatView(entries, 'spares', null).map((e) => e.card)).toEqual(['7h']);
    expect(countSpares(entries)).toBe(1);
    expect(flatView(entries, 'newest', 'back-deco').map((e) => e.card)).toEqual(['7h']);
  });

  it('lays a variant out in deck order, with gaps only for All', () => {
    const owned = variantCells(data, entries, 'foil', null, false);
    expect(owned.map((c) => (c.kind === 'owned' ? `${c.entry.card}:${c.entry.back}` : c.card.id))).toEqual(['2s:back-classic', '7h:back-classic', '7h:back-deco']);
    expect(variantCells(data, entries, 'foil', null, true)).toHaveLength(52 + 1);
    // One back's full set: the 7♥ with a Classic back is a gap in the Art Deco set.
    const deco = variantCells(data, entries, 'foil', 'back-deco', true);
    expect(deco).toHaveLength(52);
    expect(deco.filter((c) => c.kind === 'owned')).toHaveLength(1);
  });

  it('counts each back’s set of a variant', () => {
    const p = backProgress(data, entries, 'foil');
    expect(p.find((x) => x.back === 'back-classic')).toEqual({ back: 'back-classic', have: 2, total: 52 });
    expect(p.find((x) => x.back === 'back-deco')).toEqual({ back: 'back-deco', have: 1, total: 52 });
    expect(backProgress(data, entries, 'royal')[0].total).toBe(12);
    expect(setTotals(data, entries, 'back-deco')).toEqual({ have: 1, total: (data.variants.length - 1) * 52 + 12 });
  });
});

describe('swapping into a full deck', () => {
  it('takes the chosen card’s place and keeps the order', () => {
    const deck = { '2s': 'foil', '7h': 'neon', Kc: 'royal' };
    const backs = { '2s': 'back-classic', '7h': 'back-deco', Kc: 'back-classic' };
    const r = swapCopy(deck, backs, '7h', { card: '9d', variant: 'glass', back: 'back-dealer' });
    expect(Object.entries(r.deck)).toEqual([
      ['2s', 'foil'],
      ['9d', 'glass'],
      ['Kc', 'royal'],
    ]);
    expect(r.backs).toEqual({ '2s': 'back-classic', Kc: 'back-classic', '9d': 'back-dealer' });
  });
});
