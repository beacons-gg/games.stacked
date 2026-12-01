import { createRun, DEFAULT_GAME_DATA as data, playHand, scoreHand, type PlayingCard, type RunState } from '@/game';
import { ACHIEVEMENTS, DAILY_OBJECTIVES } from '@/progress/data';
import { applyEvent, emptyProgress, pickDaily, type ObjectiveDefinition, type ProgressEvent } from '@/progress/objectives';
import { describe, expect, it } from 'vitest';

const byId = (id: string) => [...DAILY_OBJECTIVES, ...ACHIEVEMENTS].find((d) => d.id === id)!;
const card = (rank: PlayingCard['rank'], suit: PlayingCard['suit'], variant?: string): PlayingCard => ({ id: `${rank}${suit[0]}`, rank, suit, ...(variant ? { variant } : {}) });
const ctx = { upgrades: [], discardedThisRound: 0, discardedSinceLastHand: false, roundsCleared: 0, rngState: 1 };
const run = createRun(data, 'obj', 0);
const hand = (cards: PlayingCard[], r: RunState = run): ProgressEvent => ({ type: 'hand', result: scoreHand(data, cards, ctx), run: r });
const apply = (def: ObjectiveDefinition, events: ProgressEvent[]) => events.reduce((p, e) => applyEvent(def, p, e, 1), emptyProgress());

describe('objectives', () => {
  it('hand objectives complete on the right hand only', () => {
    const sevens = [card(7, 'spades'), card(7, 'hearts'), card(7, 'clubs')];
    expect(apply(byId('lucky-seven'), [hand(sevens)]).done).toBe(true);
    expect(apply(byId('lucky-seven'), [hand(sevens.slice(0, 2))])).toMatchObject({ done: false, count: 2 });
    // Lucky Seven adds up over a run: a pair of 7s, then another 7 in a later hand.
    const one7 = hand([card(7, 'diamonds'), card(7, 'clubs')]);
    expect(apply(byId('lucky-seven'), [hand(sevens.slice(0, 2)), one7])).toMatchObject({ done: true, count: 3 });
    // ...but starts again with a new run.
    expect(apply(byId('lucky-seven'), [hand(sevens.slice(0, 2)), hand([card(7, 'diamonds'), card(2, 'clubs')], { ...run, id: 'next' })]).count).toBe(1);
    // A Straight Flush is a Straight too.
    const straightFlush = [5, 6, 7, 8, 9].map((r) => card(r as PlayingCard['rank'], 'spades'));
    expect(apply(byId('straight-shooter'), [hand(straightFlush)]).done).toBe(true);
    const flush = [2, 5, 9, 11, 13].map((r) => card(r as PlayingCard['rank'], 'hearts'));
    expect(apply(byId('red-carpet'), [hand(flush)]).done).toBe(true);
    expect(apply(byId('full-house'), [hand(flush)]).done).toBe(false);
  });

  it('counts runs and only wins where asked', () => {
    const lost = { ...run, phase: 'lost' as const };
    const won = { ...run, phase: 'won' as const };
    const p = apply(byId('three-runs'), [{ type: 'run_end', run: lost }, { type: 'run_end', run: won }]);
    expect(p).toMatchObject({ count: 2, done: false });
    expect(apply(byId('three-runs'), [{ type: 'run_end', run: lost }, { type: 'run_end', run: lost }, { type: 'run_end', run: won }]).done).toBe(true);
    expect(apply(byId('first-victory'), [{ type: 'run_end', run: lost }]).done).toBe(false);
    expect(apply(byId('no-second-chances'), [{ type: 'run_end', run: { ...won, stats: { ...won.stats, cardsDiscarded: 2 } } }]).done).toBe(false);
    expect(apply(byId('standard-bearer'), [{ type: 'run_end', run: { ...won, deckVariants: { As: 'foil' } } }]).done).toBe(false);
    expect(apply(byId('standard-bearer'), [{ type: 'run_end', run: won }]).done).toBe(true);
  });

  it('The Collector counts different variants within one run', () => {
    const def = byId('the-collector');
    const a = hand([card(7, 'spades', 'foil'), card(7, 'hearts', 'neon')]);
    const b = hand([card(9, 'spades', 'holo'), card(9, 'hearts')]);
    expect(apply(def, [a, b]).done).toBe(true);
    const otherRun = hand([card(9, 'spades', 'holo'), card(9, 'hearts')], { ...run, id: 'another-run' });
    expect(apply(def, [a, otherRun])).toMatchObject({ done: false, count: 1 });
  });

  it('The Collector counts a variant card that scores, even when its bonus did nothing', () => {
    const def = byId('the-collector');
    // Lucky with no hit adds nothing itself; Inferno alone (no other heart) adds nothing either.
    const lucky = hand([card(7, 'spades', 'lucky'), card(7, 'clubs')]);
    const inferno = hand([card(8, 'hearts', 'inferno'), card(8, 'clubs')]);
    const foil = hand([card(9, 'spades', 'foil'), card(9, 'clubs')]);
    expect(apply(def, [lucky, inferno, foil])).toMatchObject({ done: true, count: 3 });
    // A variant card that doesn't score (a kicker beside a pair) doesn't count.
    const kicker = hand([card(7, 'spades'), card(7, 'clubs'), card(13, 'spades', 'neon')]);
    expect(apply(def, [kicker]).count).toBe(0);
  });

  it('a finished objective never changes again', () => {
    const def = byId('first-run');
    const done = applyEvent(def, emptyProgress(), { type: 'run_end', run }, 5);
    expect(applyEvent(def, done, { type: 'run_end', run }, 9)).toBe(done);
    expect(done.doneAt).toBe(5);
  });

  it('snapshot achievements read what the player owns and has done', () => {
    const snap = { type: 'snapshot' as const, ownedRarities: [] as ('common' | 'legendary')[], contributed: false, cachesClaimed: 0 };
    expect(apply(byId('first-legendary'), [{ ...snap, ownedRarities: ['common', 'legendary'] }]).done).toBe(true);
    expect(apply(byId('community'), [{ ...snap, contributed: true }]).done).toBe(true);
    expect(apply(byId('explorer'), [{ ...snap, cachesClaimed: 2 }])).toMatchObject({ count: 2, done: false });
    expect(apply(byId('explorer'), [{ ...snap, cachesClaimed: 2 }, { ...snap, cachesClaimed: 3 }]).done).toBe(true);
    expect(apply(byId('first-cache'), [{ ...snap, cachesClaimed: 1 }]).done).toBe(true);
  });

  it('picks the same three a day, and The Collector only for players with variants', () => {
    const a = pickDaily(DAILY_OBJECTIVES, 'i:2026-11-25', 3, { variants: 0, drop: false });
    expect(pickDaily(DAILY_OBJECTIVES, 'i:2026-11-25', 3, { variants: 0, drop: false })).toEqual(a);
    expect(a).toHaveLength(3);
    for (let i = 0; i < 50; i++) expect(pickDaily(DAILY_OBJECTIVES, `s${i}`, 3, { variants: 0, drop: false }).some((d) => d.id === 'the-collector')).toBe(false);
    expect(Array.from({ length: 50 }, (_, i) => pickDaily(DAILY_OBJECTIVES, `s${i}`, 3, { variants: 5, drop: false })).some((p) => p.some((d) => d.id === 'the-collector'))).toBe(true);
  });

  it('Pay It Forward: offered only with a card to drop, done by one drop', () => {
    for (let i = 0; i < 50; i++) expect(pickDaily(DAILY_OBJECTIVES, `s${i}`, 3, { variants: 5, drop: false }).some((d) => d.id === 'pay-it-forward')).toBe(false);
    expect(Array.from({ length: 50 }, (_, i) => pickDaily(DAILY_OBJECTIVES, `s${i}`, 3, { variants: 5, drop: true })).some((p) => p.some((d) => d.id === 'pay-it-forward'))).toBe(true);
    const d = byId('pay-it-forward');
    expect(applyEvent(d, emptyProgress(), { type: 'run_end', run: createRun(data, 'x', 0) }, 1).done).toBe(false);
    expect(applyEvent(d, emptyProgress(), { type: 'card_dropped' }, 1).done).toBe(true);
  });

  it('real hands from a run feed progress', () => {
    const r = createRun(data, 'feed', 0);
    const { result, run: next } = playHand(data, r, [r.hand[0].id], 0);
    expect(applyEvent(byId('full-build'), emptyProgress(), { type: 'hand', result, run: next }, 0).done).toBe(false);
  });
});
