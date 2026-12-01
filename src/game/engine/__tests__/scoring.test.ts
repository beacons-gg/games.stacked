import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_DATA as data } from '../../data';
import type { GameData, HandTypeId, Rank, UpgradeEffect } from '../../types';
import { scoreHand, type ScoreContext } from '../scoring';
import { cards } from './helpers';

const ctx = (over: Partial<ScoreContext> = {}): ScoreContext => ({
  upgrades: [],
  discardedThisRound: 0,
  discardedSinceLastHand: false,
  roundsCleared: 0,
  rngState: 42,
  ...over,
});
const score = (codes: string, over: Partial<ScoreContext> = {}, d: GameData = data) =>
  scoreHand(d, cards(codes), ctx(over));

describe('base scoring', () => {
  it('matches the spec example: three of a kind', () => {
    // 30 base + 7+7+7 card chips = 51 chips, ×3
    const r = score('7s 7h 7c 2d 9d');
    expect(r.chips).toBe(51);
    expect(r.mult).toBe(3);
    expect(r.score).toBe(153);
  });

  it('scores a single high card', () => {
    const r = score('As');
    expect(r).toMatchObject({ handType: 'high_card', chips: 5 + 11, mult: 1, score: 16 });
  });

  it('records a step per scored card with running totals', () => {
    const r = score('Ks Kh');
    expect(r.steps.map((s) => [s.label, s.chipsAfter, s.multAfter])).toEqual([
      ['Pair', 10, 2],
      ['K♠', 20, 2],
      ['K♥', 30, 2],
    ]);
  });

  it('is data driven', () => {
    const custom: GameData = {
      ...data,
      hands: { ...data.hands, pair: { ...data.hands.pair, chips: 100, mult: 10 } },
    };
    expect(score('2s 2h', {}, custom).score).toBe((100 + 4) * 10);
  });
});

/**
 * Effect tests read amounts from the data so that rebalancing an upgrade does
 * not break them; they check the mechanic, not the number.
 */
function effect<T extends UpgradeEffect['type']>(id: string, type: T): Extract<UpgradeEffect, { type: T }> {
  const found = data.upgrades.find((u) => u.id === id)?.effects.find((e) => e.type === type);
  if (!found) throw new Error(`${id} has no ${type} effect`);
  return found as Extract<UpgradeEffect, { type: T }>;
}
const chipsOf = (rank: Rank) => data.rules.cardChips[rank];
const base = (h: HandTypeId) => data.hands[h];

describe('upgrade effects', () => {
  it('Lucky Seven adds mult per scored 7 only', () => {
    const { amount } = effect('lucky_seven', 'card_mult');
    expect(score('7s 7h 2c', { upgrades: ['lucky_seven'] }).mult).toBe(base('pair').mult + 2 * amount);
    expect(score('8s 8h 7c', { upgrades: ['lucky_seven'] }).mult).toBe(base('pair').mult); // 7 is a kicker
  });

  it('Wildfire adds mult per scored heart', () => {
    const { amount } = effect('wildfire', 'card_mult');
    expect(score('2h 7h 9h Jh Kh', { upgrades: ['wildfire'] }).mult).toBe(base('flush').mult + 5 * amount);
  });

  it('Greed multiplies face card chips only', () => {
    const { factor } = effect('greed', 'card_chip_factor');
    expect(score('Ks Kh', { upgrades: ['greed'] }).chips).toBe(base('pair').chips + 2 * chipsOf(13) * factor);
    expect(score('As Ah', { upgrades: ['greed'] }).chips).toBe(base('pair').chips + 2 * chipsOf(14));
  });

  it('Royalty adds mult for kings and queens', () => {
    const { amount } = effect('royalty', 'card_mult');
    expect(score('Ks Kh', { upgrades: ['royalty'] }).mult).toBe(base('pair').mult + 2 * amount);
    expect(score('Js Jh', { upgrades: ['royalty'] }).mult).toBe(base('pair').mult);
  });

  it('Recycler adds chips per discarded card', () => {
    const { amount } = effect('recycler', 'chips_per_discarded_card');
    expect(score('2s 2h', { upgrades: ['recycler'], discardedThisRound: 4 }).chips).toBe(
      base('pair').chips + 2 * chipsOf(2) + 4 * amount,
    );
  });

  it('Echo retriggers the last scored card', () => {
    const { times } = effect('echo', 'retrigger');
    const r = score('Ks Qh', { upgrades: ['echo'] }); // high card: only the K scores
    expect(r.chips).toBe(base('high_card').chips + chipsOf(13) * (1 + times));
  });

  it('Echo also retriggers per-card upgrades', () => {
    const { times } = effect('echo', 'retrigger');
    const { amount } = effect('lucky_seven', 'card_mult');
    const r = score('7s 7h', { upgrades: ['lucky_seven', 'echo'] });
    expect(r.mult).toBe(base('pair').mult + amount * (2 + times));
  });

  it('Minimalist rewards playing fewer cards', () => {
    const { amount } = effect('minimalist', 'mult_per_unplayed_slot');
    expect(score('2s 2h', { upgrades: ['minimalist'] }).mult).toBe(base('pair').mult + 3 * amount);
    expect(score('3s 4h 5c 6d 7d', { upgrades: ['minimalist'] }).mult).toBe(base('straight').mult);
  });

  it('Momentum scales with rounds cleared', () => {
    const { amount } = effect('momentum', 'mult_per_round_cleared');
    expect(score('2s 2h', { upgrades: ['momentum'], roundsCleared: 3 }).mult).toBe(base('pair').mult + 3 * amount);
    expect(score('2s 2h', { upgrades: ['momentum'] }).mult).toBe(base('pair').mult);
  });

  it('Collector rewards runs of 3+ consecutive played ranks', () => {
    const { amount } = effect('collector', 'chips_per_run_card');
    const pairChips = base('pair').chips + 2 * chipsOf(7);
    expect(score('7s 7h 8c 9d', { upgrades: ['collector'] }).chips).toBe(pairChips + 4 * amount);
    expect(score('7s 7h 9d', { upgrades: ['collector'] }).chips).toBe(pairChips);
  });

  it('Double Down multiplies only after a discard', () => {
    const { factor } = effect('double_down', 'xmult_after_discard');
    expect(score('2s 2h', { upgrades: ['double_down'], discardedSinceLastHand: true }).mult).toBe(base('pair').mult * factor);
    expect(score('2s 2h', { upgrades: ['double_down'] }).mult).toBe(base('pair').mult);
  });

  it('Wild Card makes four-suit flushes and boosts them', () => {
    const { amount } = effect('wild_card', 'hand_mult');
    const r = score('2h 7h 9h Jh Ks', { upgrades: ['wild_card'] });
    expect(r.handType).toBe('flush');
    expect(r.mult).toBe(base('flush').mult + amount);
    expect(score('2s 2h', { upgrades: ['wild_card'] }).mult).toBe(base('pair').mult);
  });

  it('Overclock multiplies mult', () => {
    const { factor } = effect('overclock', 'hand_xmult');
    expect(score('2s 2h', { upgrades: ['overclock'] }).mult).toBe(base('pair').mult * factor);
  });

  it('applies multipliers after all additive bonuses, whatever the upgrade order', () => {
    const { factor } = effect('overclock', 'hand_xmult');
    const { amount } = effect('lucky_seven', 'card_mult');
    const expected = (base('pair').mult + 2 * amount) * factor;
    expect(score('7s 7h', { upgrades: ['overclock', 'lucky_seven'] }).mult).toBe(expected);
    expect(score('7s 7h', { upgrades: ['lucky_seven', 'overclock'] }).mult).toBe(expected);
  });

  it('Mirror copies the upgrade to its left, and nothing when first', () => {
    const { amount } = effect('lucky_seven', 'card_mult');
    expect(score('7s 7h', { upgrades: ['lucky_seven', 'mirror'] }).mult).toBe(base('pair').mult + 4 * amount);
    expect(score('7s 7h', { upgrades: ['mirror', 'lucky_seven'] }).mult).toBe(base('pair').mult + 2 * amount);
    expect(score('7s 7h', { upgrades: ['mirror'] }).mult).toBe(base('pair').mult);
  });

  it('random upgrades are deterministic for a given rng state', () => {
    const a = score('Ks Kh 2c', { upgrades: ['glitch', 'chaos'], rngState: 7 });
    const b = score('Ks Kh 2c', { upgrades: ['glitch', 'chaos'], rngState: 7 });
    expect(a).toEqual(b);
    expect(a.rngState).not.toBe(7);
  });

  it('Glitch rerolls one scored card within range', () => {
    const { min, max } = effect('glitch', 'reroll_card_chips');
    for (let seed = 1; seed < 50; seed++) {
      const r = score('Ks Kh', { upgrades: ['glitch'], rngState: seed });
      const glitched = r.steps.filter((s) => s.source === 'glitch');
      expect(glitched).toHaveLength(1);
      expect(glitched[0].chips).toBeGreaterThanOrEqual(min);
      expect(glitched[0].chips).toBeLessThanOrEqual(max);
    }
  });

  it('final score is chips × mult, floored', () => {
    for (let seed = 1; seed < 30; seed++) {
      const r = score('Ks Kh', { upgrades: ['chaos'], rngState: seed });
      expect(r.score).toBe(Math.floor(r.chips * r.mult));
    }
  });

  it('every upgrade has a description, effects and a unique id', () => {
    for (const u of data.upgrades) {
      expect(u.description.length).toBeGreaterThan(5);
      expect(u.effects.length).toBeGreaterThan(0);
    }
    expect(new Set(data.upgrades.map((u) => u.id)).size).toBe(data.upgrades.length);
  });

  it('every upgrade can be scored on its own and in combination', () => {
    const all = data.upgrades.map((u) => u.id);
    for (const id of all) expect(() => score('7h 8h 9h 10h Jh', { upgrades: [id] })).not.toThrow();
    const r = score('7h 8h 9h 10h Jh', { upgrades: all, discardedThisRound: 5, discardedSinceLastHand: true, roundsCleared: 4 });
    expect(r.score).toBeGreaterThan(0);
  });
});
