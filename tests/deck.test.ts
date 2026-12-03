import { BACKS } from '@/cosmetics/catalog';
import { activeDeck, cardsForVariant, collectibleCount, groupCollection, toggleSlot } from '@/collection/deck';
import { createRun, DEFAULT_GAME_DATA as data, RuleError } from '@/game';
import type { OwnedCard } from '@/storage/collection';
import { describe, expect, it } from 'vitest';

let n = 0;
const own = (rank: OwnedCard['rank'], suit: OwnedCard['suit'], variant: string, source = 'Test'): OwnedCard => ({
  unique: `u${++n}`,
  rank,
  suit,
  variant,
  room: 'r',
  source,
  minter: 'm',
  acquiredAt: n,
});
const SLOTS = data.rules.variantSlots;

describe('collection', () => {
  it('groups copies of the same card and variant', () => {
    const entries = groupCollection(data, [own(7, 'hearts', 'foil', 'Great Shuffle'), own(7, 'hearts', 'foil', 'Pike Place'), own(7, 'hearts', 'neon')]);
    expect(entries.map((e) => [e.card, e.variant, e.copies])).toEqual([
      ['7h', 'foil', 2],
      ['7h', 'neon', 1],
    ]);
    expect(entries[0].sources).toEqual(['Great Shuffle', 'Pike Place']);
  });

  it('skips variants this version does not know', () => {
    expect(groupCollection(data, [own(7, 'hearts', 'from-the-future')])).toEqual([]);
  });

  it('counts what there is to collect (Royal only on face cards)', () => {
    expect(cardsForVariant(data, 'royal')).toHaveLength(12);
    expect(cardsForVariant(data, 'foil')).toHaveLength(52);
    // Every card comes with each back (Classic, Art Deco, Dealer, San Juan, Street): each one a card to collect.
    expect(BACKS).toHaveLength(5);
    expect(collectibleCount(data)).toBe(((data.variants.length - 1) * 52 + 12) * BACKS.length);
  });
});

describe('personal deck', () => {
  it('starts from the oldest finds, one variant per card, up to the slot limit', () => {
    const owned = [own(7, 'hearts', 'foil'), own(7, 'hearts', 'neon'), ...[2, 3, 4, 5, 6, 8].map((r) => own(r as OwnedCard['rank'], 'spades', 'brass'))];
    const deck = activeDeck(data, null, owned);
    expect(Object.keys(deck)).toHaveLength(SLOTS);
    expect(deck['7h']).toBe('foil');
  });

  it('keeps only saved slots the player still owns', () => {
    const deck = activeDeck(data, { '7h': 'foil', As: 'gilded' }, [own(7, 'hearts', 'foil')]);
    expect(deck).toEqual({ '7h': 'foil' });
  });

  it('adds, swaps and removes by tapping, and refuses when full', () => {
    let deck = {};
    for (const card of ['2s', '3s', '4s', '5s', '6s'].slice(0, SLOTS)) deck = toggleSlot(data, deck, card, 'brass').deck;
    expect(toggleSlot(data, deck, '9h', 'foil').change).toBe('full');
    const swapped = toggleSlot(data, deck, '2s', 'neon');
    expect(swapped).toMatchObject({ change: 'replaced', deck: { '2s': 'neon' } });
    const removed = toggleSlot(data, swapped.deck, '2s', 'neon');
    expect(removed.change).toBe('removed');
    expect(removed.deck['2s']).toBeUndefined();
  });

  it('the engine refuses a deck over the slot limit', () => {
    const tooMany = Object.fromEntries(['2s', '3s', '4s', '5s', '6s', '7s', '8s'].slice(0, SLOTS + 1).map((c) => [c, 'brass']));
    expect(() => createRun(data, 's', 0, { personalVariants: tooMany })).toThrow(RuleError);
    expect(() => createRun(data, 's', 0, { challenge: { id: 'c' }, personalVariants: tooMany })).not.toThrow(); // ignored by challenges
  });
});

describe('card backs', async () => {
  const { activeBacks, entryKey, inDeck, toggleCopy } = await import('@/collection/deck');
  const own2 = (rank: number, suit: string, variant: string, back?: string, n = 0) =>
    ({ unique: `${rank}${suit}${variant}${back}${n}`, origin: 'device', rank, suit, variant, back, room: '', source: 'x', minter: '', acquiredAt: n }) as never;

  it('the same card with another back is another card to collect', () => {
    const entries = groupCollection(data, [own2(7, 'hearts', 'foil'), own2(7, 'hearts', 'foil', 'back-deco', 1), own2(7, 'hearts', 'foil', 'back-classic', 2)]);
    expect(entries.map((e) => [e.back, e.copies])).toEqual([
      ['back-classic', 2],
      ['back-deco', 1],
    ]);
    expect(entryKey('7h', 'foil', undefined)).toBe('7h:foil:back-classic');
  });

  it('a deck slot remembers which back, and swaps backs without leaving the deck', () => {
    const owned = [own2(7, 'hearts', 'foil'), own2(7, 'hearts', 'foil', 'back-deco', 1)];
    const deco = { card: '7h', variant: 'foil', back: 'back-deco' };
    const added = toggleCopy(data, {}, {}, deco);
    expect(added).toMatchObject({ change: 'added', deck: { '7h': 'foil' }, backs: { '7h': 'back-deco' } });
    const swapped = toggleCopy(data, added.deck, added.backs, { ...deco, back: 'back-classic' });
    expect(swapped).toMatchObject({ change: 'replaced', deck: { '7h': 'foil' }, backs: { '7h': 'back-classic' } });
    expect(inDeck(swapped.deck, swapped.backs, deco)).toBe(false);
    const removed = toggleCopy(data, swapped.deck, swapped.backs, { ...deco, back: 'back-classic' });
    expect(removed).toMatchObject({ change: 'removed', deck: {}, backs: {} });
    // A back the player no longer owns falls back to one they do.
    expect(activeBacks(data, { '7h': 'foil' }, { '7h': 'back-deco' }, [own2(7, 'hearts', 'foil')])).toEqual({ '7h': 'back-classic' });
  });
});
