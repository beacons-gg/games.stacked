import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_DATA as data } from '../../data';
import type { PlayingCard, ScoreChance } from '../../types';
import { cardFromId, createDeck } from '../cards';
import { chooseUpgrade, createRun, playHand, RuleError } from '../run';
import { scoreHand, type ScoreContext } from '../scoring';
import { Rng } from '../random';
import { c } from './helpers';

const ctx = (over: Partial<ScoreContext> = {}): ScoreContext => ({
  upgrades: [],
  discardedThisRound: 0,
  discardedSinceLastHand: false,
  roundsCleared: 0,
  rngState: 1,
  ...over,
});
const variantOf = (id: string) => data.variants.find((v) => v.id === id)!;
type Effect = (typeof data.variants)[number]['effects'][number];
const effectOf = <T extends Effect['type']>(id: string, type: T) =>
  variantOf(id).effects.find((e): e is Extract<Effect, { type: T }> => e.type === type)!;
const amount = (id: string, type: 'card_chips' | 'card_mult') =>
  variantOf(id)
    .effects.filter((e): e is Extract<Effect, { type: 'card_chips' | 'card_mult' }> => e.type === type)
    .reduce((a, e) => a + e.amount, 0);
/** A context whose first roll lands at `roll` (0–1), for the chance-based variants. */
const ctxRolling = (want: (r: number) => boolean) => {
  for (let state = 1; state < 10_000; state++) if (want(new Rng(state).next())) return ctx({ rngState: state });
  throw new Error('no such state');
};
const withVariant = (code: string, variant: string): PlayingCard => ({ ...c(code), variant });
const NOW = 1_700_000_000_000;

describe('card variants', () => {
  it('apply when the card scores', () => {
    const plain = scoreHand(data, [c('7s'), c('7h')], ctx());
    const foil = scoreHand(data, [c('7s'), withVariant('7h', 'foil')], ctx());
    expect(foil.mult).toBe(plain.mult + amount('foil', 'card_mult'));
    expect(foil.chips).toBe(plain.chips);
    const neon = scoreHand(data, [c('7s'), withVariant('7h', 'neon')], ctx());
    expect(neon.chips).toBe(plain.chips + amount('neon', 'card_chips'));
  });

  it('do nothing on a kicker that does not score', () => {
    const plain = scoreHand(data, [c('7s'), c('7h'), c('2d')], ctx());
    const kicker = scoreHand(data, [c('7s'), c('7h'), withVariant('2d', 'holo')], ctx());
    expect(kicker.score).toBe(plain.score);
  });

  it('retrigger with the card (Echo)', () => {
    const echoTimes = 2; // data: Echo retriggers the last card twice
    const r = scoreHand(data, [withVariant('Kh', 'foil')], ctx({ upgrades: ['echo'] }));
    expect(r.mult).toBe(data.hands.high_card.mult + amount('foil', 'card_mult') * (1 + echoTimes));
    expect(r.steps.filter((s) => s.source === 'variant:foil')).toHaveLength(1 + echoTimes);
  });

  it('replace the standard card: the deck stays 52 unique cards', () => {
    const deck = createDeck({ '7h': 'foil' });
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map((x) => x.id)).size).toBe(52);
    expect(deck.find((x) => x.id === '7h')?.variant).toBe('foil');
  });

  it('Arcade runs use personal variants in every round', () => {
    const run = createRun(data, 'v', NOW, { personalVariants: { As: 'neon' } });
    expect(run.deckVariants).toEqual({ As: 'neon' });
    const all = [...run.hand, ...run.drawPile];
    expect(all.find((x) => x.id === 'As')?.variant).toBe('neon');
  });

  it('challenges use their own variants and ignore personal ones unless allowed', () => {
    const challenge = { id: 'c', variants: { '7h': 'foil' } };
    const fair = createRun(data, 's', NOW, { challenge, personalVariants: { As: 'holo' } });
    expect(fair.deckVariants).toEqual({ '7h': 'foil' });
    const open = createRun(data, 's', NOW, {
      challenge: { ...challenge, allowPersonalVariants: true },
      personalVariants: { As: 'holo', '7h': 'neon' },
    });
    expect(open.deckVariants).toEqual({ As: 'holo', '7h': 'foil' }); // challenge wins on conflicts
  });

  it('parse card ids back into cards', () => {
    for (const card of createDeck()) expect(cardFromId(card.id)).toEqual(card);
    expect(cardFromId('7h', 'foil')?.variant).toBe('foil');
    expect(cardFromId('1z')).toBeNull();
  });

  it('reject unknown cards and variants', () => {
    expect(() => createRun(data, 's', NOW, { personalVariants: { '1z': 'foil' } })).toThrow(RuleError);
    expect(() => createRun(data, 's', NOW, { personalVariants: { As: 'nope' } })).toThrow();
  });

  it('Gilded multiplies Mult after every additive bonus', () => {
    const plain = scoreHand(data, [c('Ks'), c('Kh')], ctx());
    const gilded = scoreHand(data, [c('Ks'), withVariant('Kh', 'gilded')], ctx());
    expect(gilded.mult).toBeCloseTo(plain.mult * effectOf('gilded', 'card_xmult').factor);
    expect(gilded.steps[gilded.steps.length - 1]).toMatchObject({ source: 'variant:gilded', cardId: 'Kh' });
  });

  it('Inferno adds Mult for each other scoring heart', () => {
    const per = effectOf('inferno', 'mult_per_other_scoring_suit').amount;
    const flush = ['2h', '5h', '9h', 'Jh'].map(c);
    const plain = scoreHand(data, [...flush, c('Kh')], ctx());
    const inferno = scoreHand(data, [...flush, withVariant('Kh', 'inferno')], ctx());
    expect(inferno.mult).toBe(plain.mult + per * 4);
    // Alone, nothing to burn with.
    expect(scoreHand(data, [withVariant('Kh', 'inferno')], ctx()).mult).toBe(data.hands.high_card.mult);
  });

  it('Royal only goes on face cards', () => {
    expect(() => createRun(data, 's', NOW, { personalVariants: { '7h': 'royal' } })).toThrow(RuleError);
    const run = createRun(data, 's', NOW, { personalVariants: { Qh: 'royal' } });
    expect(run.deckVariants).toEqual({ Qh: 'royal' });
  });

  it('Lucky sometimes scores the card twice, from the seeded roll', () => {
    const chance = effectOf('lucky', 'retrigger_chance').chance;
    const hit = scoreHand(data, [withVariant('Ah', 'lucky')], ctxRolling((r) => r < chance));
    const miss = scoreHand(data, [withVariant('Ah', 'lucky')], ctxRolling((r) => r >= chance));
    const cardSteps = (r: typeof hit) => r.steps.filter((s) => s.cardId === 'Ah' && s.source === 'card');
    expect(cardSteps(hit)).toHaveLength(2);
    expect(cardSteps(hit)[1].event).toBe('lucky');
    expect(cardSteps(miss)).toHaveLength(1);
    expect(hit.chips).toBe(miss.chips + data.rules.cardChips[14]);
  });

  it('Glass adds Mult and may shatter for the rest of the run (never from the collection), making the next offer rarer', () => {
    const { chance, offerBoost } = effectOf('glass', 'shatter_chance');
    const plain = scoreHand(data, [c('9s'), c('9h')], ctx());
    const breaks = scoreHand(data, [c('9s'), withVariant('9h', 'glass')], ctxRolling((r) => r < chance));
    const holds = scoreHand(data, [c('9s'), withVariant('9h', 'glass')], ctxRolling((r) => r >= chance));
    expect(holds.mult).toBe(plain.mult + amount('glass', 'card_mult'));
    expect(breaks.shattered).toEqual(['9h']);
    expect(breaks.offerBoost).toBe(offerBoost);
    expect(breaks.steps.some((s) => s.event === 'shatter')).toBe(true);
    expect(holds.shattered).toEqual([]);
    expect(holds.offerBoost).toBe(0);
  });

  it('Glass never shatters when no offer can come (a raid, a Street Deal day, the last round)', () => {
    const chance = effectOf('glass', 'shatter_chance').chance;
    const cx = ctxRolling((r) => r < chance);
    const raid = { ...cx, noOffersLeft: true };
    const r = scoreHand(data, [c('9s'), withVariant('9h', 'glass')], raid);
    expect(r.shattered).toEqual([]);
    expect(r.offerBoost).toBe(0);
    // It still rolls, so later chances in the hand land as they did before.
    expect(r.rngState).toBe(scoreHand(data, [c('9s'), withVariant('9h', 'glass')], cx).rngState);
  });

  it('a breakdown counts only what is certain and lists the chances, however the luck would fall', () => {
    const hand = [withVariant('Ah', 'lucky'), withVariant('As', 'glass')];
    const chance = effectOf('lucky', 'retrigger_chance').chance;
    const ctxs = [ctxRolling((r) => r < chance), ctxRolling((r) => r >= chance)];
    for (const cx of ctxs) {
      const chances: ScoreChance[] = [];
      const r = scoreHand(data, hand, { ...cx, upgrades: ['glitch', 'chaos'] }, chances);
      expect(r.steps.some((s) => s.event)).toBe(false);
      expect(r.steps.some((s) => s.source === 'glitch' || s.source === 'chaos')).toBe(false);
      expect(r.shattered).toEqual([]);
      expect(chances.map((ch) => [ch.source, ch.cardId])).toEqual([
        ['glitch', undefined],
        ['variant:lucky', 'Ah'],
        ['variant:glass', 'As'],
        ['chaos', undefined],
      ]);
    }
    // The certain part is the same whatever the seed.
    const a = scoreHand(data, hand, { ...ctxs[0], upgrades: ['glitch'] }, []);
    const b = scoreHand(data, hand, { ...ctxs[1], upgrades: ['glitch'] }, []);
    expect(a.score).toBe(b.score);
  });

  it('a shattered card is gone from every later round, and the run replays exactly', () => {
    // Glass that always breaks, and targets any hand clears, so round 2 follows the first hand.
    const shatter: typeof data = {
      ...data,
      rules: { ...data.rules, roundTargets: [1, 1, 1, 1, 1] },
      variants: data.variants.map((v) => (v.id === 'glass' ? { ...v, effects: [{ type: 'shatter_chance' as const, chance: 1, offerBoost: 1 }] } : v)),
    };
    const seed = Array.from({ length: 200 }, (_, i) => `glass-${i}`).find((sd) =>
      createRun(shatter, sd, NOW, { personalVariants: { As: 'glass' } }).hand.some((x) => x.id === 'As'),
    )!;
    const cleared = () => playHand(shatter, createRun(shatter, seed, NOW, { personalVariants: { As: 'glass' } }), ['As'], NOW).run;
    const play = () => chooseUpgrade(shatter, cleared(), null);
    // The offer after the shatter has no commons; the next round starts unboosted.
    const offered = cleared();
    expect(offered.offerBoost).toBe(1);
    expect(offered.offer!.every((id) => data.upgrades.find((u) => u.id === id)!.rarity !== 'common')).toBe(true);
    const round2 = play();
    expect(round2.offerBoost).toBe(0);
    expect(round2).toEqual(play());
    expect(round2.round).toBe(2);
    expect(round2.shattered).toEqual(['As']);
    expect([...round2.hand, ...round2.drawPile].some((x) => x.id === 'As')).toBe(false);
    expect(round2.hand.length + round2.drawPile.length).toBe(51);
    expect(round2.deckVariants).toEqual({ As: 'glass' }); // the collection's card is untouched

    // A one-round run: no offer comes after its only round, so its Glass stays whole.
    const short = (sd: string) => createRun(shatter, sd, NOW, { personalVariants: { As: 'glass' }, challenge: { id: 'short', rounds: 1 } });
    const last = Array.from({ length: 200 }, (_, i) => `glass-${i}`).find((sd) => short(sd).hand.some((x) => x.id === 'As'))!;
    const won = playHand(shatter, short(last), ['As'], NOW);
    expect(won.result.shattered).toEqual([]);
    expect(won.run.phase).toBe('won');
  });

  it('older saves without a shattered list still deal the full deck', () => {
    const run = createRun(data, 'old', NOW);
    const { shattered: _ignored, ...old } = run;
    expect([...old.hand, ...old.drawPile]).toHaveLength(52);
  });
});
