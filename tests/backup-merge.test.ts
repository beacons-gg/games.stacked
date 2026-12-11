import { decodeAppDataJson, encodeAppDataJson } from '@beaconsgg/identity';
import { canonicalJson } from '@beaconsgg/protocol-types';
import { describe, expect, it } from 'vitest';
import { mergeSaves } from '@/backup/merge';
import { EMPTY_SAVE, isSave, NewerSaveError, saveCodec, type SaveV1 } from '@/backup/save';
import type { OwnedCard } from '@/storage/collection';
import type { Share } from '@/storage/shares';

const T = Date.parse('2026-12-11T10:00:00Z');

const card = (unique: string, acquiredAt = T, origin: 'device' | 'stack' = 'device'): OwnedCard => ({
  unique,
  origin,
  rank: 7,
  suit: 'hearts',
  variant: 'foil',
  room: origin === 'stack' ? 'stack-1@a.test' : '',
  source: 'Daily pack',
  minter: '',
  acquiredAt,
  ...(origin === 'stack' && { item: { unique, birth: { kind: 'card' }, mintedBy: { id: 'did:key:z', sig: 'sig' } } }),
});

const save = (patch: Partial<SaveV1>): SaveV1 => ({ ...EMPTY_SAVE, ...patch });

/** A small random save whose keys overlap with others', so the merge has something to decide. */
function randomSave(seed: number): SaveV1 {
  let x = seed;
  const rand = (n: number) => {
    x = (x * 1103515245 + 12345) % 2 ** 31;
    return x % n;
  };
  const pick = <T,>(list: readonly T[]) => list[rand(list.length)];
  const some = <T,>(make: (i: number) => [string, T]) => Object.fromEntries(Array.from({ length: rand(4) }, (_, i) => make(i)));
  const statuses: Share['status'][] = ['waiting', 'won', 'back'];
  return save({
    held: {
      cards: some(() => {
        const u = `c${rand(5)}`;
        return [u, card(u, T + rand(4), pick(['device', 'stack'] as const))];
      }),
      gone: some(() => [`c${rand(5)}`, T + rand(4)]),
    },
    ledger: some(() => [`7:hearts:${pick(['foil', 'gold'])}`, [`c${rand(5)}`, `c${rand(5)}`]]),
    cacheRooms: Array.from({ length: rand(3) }, () => `cache-${rand(3)}`),
    deck: rand(2) ? { at: T + rand(3), variants: { [`${rand(3)}`]: 'foil' }, backs: {} } : null,
    shares: some(() => {
      const item = `i${rand(3)}`;
      const won = rand(2) === 1;
      const seen = pick([true, false, undefined]);
      const share: Share = { item, stackId: `s${rand(2)}`, rank: 7, suit: 'hearts', variant: 'foil', droppedAt: T + rand(3), status: pick(statuses), ...(won && { wonAt: T + rand(3) }), ...(seen !== undefined && { seen }) };
      return [item, share];
    }),
    firstDropGift: rand(2) === 1,
    achievements: some(() => [`a${rand(3)}`, { count: rand(5), done: rand(2) === 1, ...(rand(2) && { doneAt: T + rand(3) }), claimed: rand(2) === 1 }]),
    arcade: { bestScore: rand(100), bestRound: rand(8), runs: rand(9), wins: rand(4), bestHand: rand(2) ? { score: rand(50), handType: pick(['pair', 'flush'] as const) } : null, seenUpgrades: [`u${rand(3)}`], pickedUpgrades: [] },
    raids: rand(2) ? { at: T + rand(3), wins: rand(3), passes: rand(3) } : null,
    streetBest: rand(1000),
    blocked: some(() => [`did:${rand(3)}`, { blocked: rand(2) === 1, at: T + rand(3) }]),
    terms: rand(3),
  });
}

const json = (s: SaveV1) => canonicalJson(s);

describe('merging backups', () => {
  const saves = Array.from({ length: 60 }, (_, i) => randomSave(i + 1));

  it('gives the same result in any order, and changes nothing merged again', () => {
    for (let i = 0; i < saves.length - 2; i++) {
      const [a, b, c] = saves.slice(i, i + 3);
      expect(json(mergeSaves(a, b))).toBe(json(mergeSaves(b, a)));
      expect(json(mergeSaves(mergeSaves(a, b), c))).toBe(json(mergeSaves(a, mergeSaves(b, c))));
      const ab = mergeSaves(a, b);
      expect(json(mergeSaves(ab, ab))).toBe(json(ab));
      expect(json(mergeSaves(ab, a))).toBe(json(ab));
      expect(isSave(ab)).toBe(true);
    }
  });

  it('a card dropped on one phone is gone from the other, and counts again once won back', () => {
    const both = save({ held: { cards: { c1: card('c1', T) }, gone: {} } });
    const dropped = save({ held: { cards: {}, gone: { c1: T + 5 } } });
    expect(mergeSaves(both, dropped).held.cards).toEqual({});
    expect(mergeSaves(both, dropped).held.gone).toEqual({ c1: T + 5 });
    const wonBack = save({ held: { cards: { c1: card('c1', T + 9, 'stack') }, gone: {} } });
    expect(Object.keys(mergeSaves(mergeSaves(both, dropped), wonBack).held.cards)).toEqual(['c1']);
  });

  it('keeps cards from both phones, and lifetime copies from both', () => {
    const a = save({ held: { cards: { p1: card('p1') }, gone: {} }, ledger: { '7:hearts:foil': ['p1'] } });
    const b = save({ held: { cards: { p2: card('p2') }, gone: {} }, ledger: { '7:hearts:foil': ['p2', 'old'] } });
    const m = mergeSaves(a, b);
    expect(Object.keys(m.held.cards).sort()).toEqual(['p1', 'p2']);
    expect(m.ledger['7:hearts:foil']).toEqual(['old', 'p1', 'p2']);
  });

  it('the latest deck, raid passes and block win; bests, achievements and terms only go up', () => {
    const a = save({
      deck: { at: T + 2, variants: { '0': 'foil' }, backs: {} },
      raids: { at: T + 1, wins: 2, passes: 1 },
      blocked: { 'did:x': { blocked: true, at: T + 1 } },
      achievements: { first: { count: 3, done: true, doneAt: T + 4, claimed: false } },
      arcade: { ...EMPTY_SAVE.arcade, bestScore: 900, runs: 4 },
      terms: 1,
    });
    const b = save({
      deck: { at: T + 1, variants: { '0': 'gold' }, backs: {} },
      raids: { at: T + 3, wins: 0, passes: 0 },
      blocked: { 'did:x': { blocked: false, at: T + 2 } },
      achievements: { first: { count: 1, done: true, doneAt: T + 2, claimed: true } },
      arcade: { ...EMPTY_SAVE.arcade, bestScore: 500, runs: 9 },
      terms: 2,
    });
    const m = mergeSaves(a, b);
    expect(m.deck?.variants).toEqual({ '0': 'foil' });
    expect(m.raids).toEqual({ at: T + 3, wins: 0, passes: 0 });
    expect(m.blocked['did:x'].blocked).toBe(false);
    expect(m.achievements.first).toEqual({ count: 3, done: true, doneAt: T + 2, claimed: true });
    expect(m.arcade).toMatchObject({ bestScore: 900, runs: 9 });
    expect(m.terms).toBe(2);
  });

  it('a share: the latest drop says where the card is, the first win is kept, and seen on either phone is seen', () => {
    const base: Share = { item: 'i1', stackId: 's1', rank: 7, suit: 'hearts', variant: 'foil', droppedAt: T, status: 'waiting' };
    const wonA: Share = { ...base, status: 'won', wonAt: T + 5, seen: false };
    const wonB: Share = { ...base, status: 'won', wonAt: T + 3, seen: true };
    expect(mergeSaves(save({ shares: { i1: base } }), save({ shares: { i1: wonA } })).shares.i1).toEqual(wonA);
    expect(mergeSaves(save({ shares: { i1: wonA } }), save({ shares: { i1: wonB } })).shares.i1).toEqual({ ...wonA, wonAt: T + 3, seen: true });
    const dropAgain: Share = { ...base, stackId: 's2', droppedAt: T + 9, seen: true };
    expect(mergeSaves(save({ shares: { i1: wonA } }), save({ shares: { i1: dropAgain } })).shares.i1).toMatchObject({ stackId: 's2', status: 'waiting', wonAt: T + 5 });
  });
});

describe('merging backups, cases between two phones', () => {
  it('a card taken back on one phone is back, not won, though the other saw it gone first', () => {
    const base: Share = { item: 'i1', stackId: 's1', rank: 7, suit: 'hearts', variant: 'foil', droppedAt: T, status: 'waiting' };
    const sawGone: Share = { ...base, status: 'won', wonAt: T + 5, seen: false };
    const tookBack: Share = { ...base, status: 'back' };
    expect(mergeSaves(save({ shares: { i1: sawGone } }), save({ shares: { i1: tookBack } })).shares.i1.status).toBe('back');
  });

  it('a card won back counts again whatever the other phone’s clock says: both times are the card’s own', () => {
    // Dropped: its copy acquired at T. Won back on a phone whose clock is an hour slow, still after T.
    const dropped = save({ held: { cards: {}, gone: { c1: T } } });
    const wonBack = save({ held: { cards: { c1: card('c1', T + 60_000, 'stack') }, gone: {} } });
    expect(Object.keys(mergeSaves(dropped, wonBack).held.cards)).toEqual(['c1']);
  });
});

describe('the backup codec', () => {
  it('reads back what it writes, the same bytes for the same data', () => {
    const s = randomSave(7);
    const bytes = saveCodec.encode(s);
    expect(saveCodec.decode(bytes)).toEqual(JSON.parse(canonicalJson(s)));
    expect(saveCodec.encode({ ...s })).toEqual(bytes);
  });

  it('refuses a save from a newer STACKED, and anything that isn’t a STACKED backup', () => {
    expect(() => saveCodec.decode(encodeAppDataJson({ ...EMPTY_SAVE, v: 2 }))).toThrow(NewerSaveError);
    expect(() => saveCodec.decode(encodeAppDataJson({ v: 1, held: [] }))).toThrow(/Not a STACKED backup/);
    const forged = { ...EMPTY_SAVE, held: { cards: { x: { ...card('x'), origin: 'world' } }, gone: {} } };
    expect(() => saveCodec.decode(encodeAppDataJson(forged))).toThrow(/Not a STACKED backup/);
    // A stack card without its signed item can't be dropped again, so it isn't one.
    const bare = { ...EMPTY_SAVE, held: { cards: { s: { ...card('s', T, 'stack'), item: undefined } }, gone: {} } };
    expect(decodeAppDataJson(encodeAppDataJson(bare))).toBeTruthy();
    expect(() => saveCodec.decode(encodeAppDataJson(bare))).toThrow(/Not a STACKED backup/);
    // A key that would reach an object's prototype when merged.
    const sneaky = new TextEncoder().encode(canonicalJson(EMPTY_SAVE).replace('"ledger":{}', '"ledger":{"__proto__":["x"]}'));
    expect(() => saveCodec.decode(sneaky)).toThrow(/Not a STACKED backup/);
  });
});
