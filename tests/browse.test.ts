import { backSummaries, flatView, startedSets, variantCells } from '@/collection/browse';
import { COSMETICS, type Cosmetic } from '@/cosmetics/catalog';
import { countSpares, groupCollection, swapCopy } from '@/collection/deck';
import { DEFAULT_GAME_DATA as data, RARITY_ORDER } from '@/game';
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

  it('lists started sets, closest to complete first', () => {
    const royal = groupCollection(data, [own(12, 'hearts', 'royal'), own(13, 'hearts', 'royal'), ...[2, 3, 4].map((r) => own(r as OwnedCard['rank'], 'clubs', 'brass'))]);
    // Royal 2/12 beats Brass 3/52.
    expect(startedSets(data, royal).map((s) => `${s.variant}:${s.have}/${s.total}`)).toEqual(['royal:2/12', 'brass:3/52']);
    expect(startedSets(data, entries).filter((s) => s.back === 'back-deco')).toEqual([{ variant: 'foil', back: 'back-deco', have: 1, total: 52 }]);
  });
});

describe('the back picker', () => {
  // As many backs as the catalog may grow to: owned ones first, then by rarity.
  const backs: Cosmetic[] = Array.from({ length: 16 }, (_, i) => ({
    id: `back-${i}`,
    kind: 'back',
    name: `Back ${i}`,
    description: '',
    rarity: RARITY_ORDER[(i * 3) % RARITY_ORDER.length],
    order: 16 - i,
    sources: [{ type: 'default' }],
  }));

  it('puts backs with cards first (catalog order), then the rest from common to rarest', () => {
    // groupCollection only knows the real catalog's backs, so the test backs go on the entries directly.
    const mine = groupCollection(data, [own(7, 'hearts', 'foil'), own(8, 'hearts', 'foil')]).map((e, i) => ({ ...e, back: ['back-3', 'back-9'][i] }));
    const list = backSummaries(data, mine, backs);
    expect(list).toHaveLength(16);
    expect(list.slice(0, 2).map((b) => b.back.id)).toEqual(['back-9', 'back-3']);
    const rest = list.slice(2).map((b) => RARITY_ORDER.indexOf(b.back.rarity));
    expect(rest).toEqual([...rest].sort((a, b) => a - b));
    expect(list[2].total).toBe((data.variants.length - 1) * 52 + 12);
  });

  it('has a distinct order for every cosmetic of a kind (so lists never tie)', () => {
    for (const kind of new Set(COSMETICS.map((c) => c.kind))) {
      const orders = COSMETICS.filter((c) => c.kind === kind).map((c) => c.order);
      expect(new Set(orders).size).toBe(orders.length);
    }
  });
});

describe('swapping into a full deck', () => {
  it('takes the chosen card’s place and keeps the order', () => {
    const deck = { '2s': 'foil', '7h': 'neon', Kc: 'royal' };
    const backs = { '2s': 'back-classic', '7h': 'back-deco', Kc: 'back-classic' };
    const r = swapCopy(deck, backs, '7h', { card: '9d', variant: 'lucky', back: 'back-dealer' });
    expect(Object.entries(r.deck)).toEqual([
      ['2s', 'foil'],
      ['9d', 'lucky'],
      ['Kc', 'royal'],
    ]);
    expect(r.backs).toEqual({ '2s': 'back-classic', Kc: 'back-classic', '9d': 'back-dealer' });
  });
});
