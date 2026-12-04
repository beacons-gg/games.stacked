import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_DATA as data } from '../../data';
import type { GameData, RunState } from '../../types';
import { createDeck } from '../cards';
import { Rng, seedToState } from '../random';
import {
  cardPlaces,
  chooseUpgrade,
  createRun,
  discardCards,
  playCost,
  playHand,
  releaseCards,
  RuleError,
} from '../run';
import { cards } from './helpers';
import { drawUpgradeOffer } from '../upgrades';

const NOW = 1_700_000_000_000;
const ids = (run: RunState, n: number) => run.hand.slice(0, n).map((c) => c.id);
/** Same rules, but a target of 1 so any hand clears the round. */
const easy: GameData = { ...data, rules: { ...data.rules, roundTargets: [1, 1, 1, 1, 1] } };
const impossible: GameData = { ...data, rules: { ...data.rules, roundTargets: [1e12] } };

describe('deck and randomness', () => {
  it('creates 52 unique cards', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map((c) => c.id)).size).toBe(52);
  });

  it('shuffles deterministically per seed', () => {
    const a = new Rng(seedToState('abc')).shuffle(createDeck());
    const b = new Rng(seedToState('abc')).shuffle(createDeck());
    const c = new Rng(seedToState('abd')).shuffle(createDeck());
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect([...a].sort((x, y) => x.id.localeCompare(y.id))).toEqual(
      createDeck().sort((x, y) => x.id.localeCompare(y.id)),
    );
  });
});

describe('run lifecycle', () => {
  it('starts round 1 with a full hand and fresh counters', () => {
    const run = createRun(data, 'seed', NOW);
    expect(run).toMatchObject({
      round: 1,
      phase: 'playing',
      targetScore: data.rules.roundTargets[0],
      playsRemaining: data.rules.playsPerRound,
      discardsRemaining: data.rules.discardsPerRound,
    });
    expect(run.hand).toHaveLength(data.rules.handSize);
    expect(run.hand.length + run.drawPile.length).toBe(52);
  });

  it('is reproducible from the seed', () => {
    expect(createRun(data, 'x', NOW)).toEqual(createRun(data, 'x', NOW));
  });

  it('playing removes cards, refills the hand and adds score', () => {
    const run = createRun(impossible, 's1', NOW);
    const played = ids(run, 2);
    const { run: next, result } = playHand(impossible, run, played, NOW);
    expect(next.hand).toHaveLength(data.rules.handSize);
    expect(next.hand.some((c) => played.includes(c.id))).toBe(false);
    expect(next.roundScore).toBe(result.score);
    expect(next.totalScore).toBe(result.score);
    expect(next.playsRemaining).toBe(run.playsRemaining - 1);
    expect(next.stats.handsPlayed).toBe(1);
    expect(next.stats.bestHand?.score).toBe(result.score);
  });

  it('does not mutate its input', () => {
    const run = createRun(data, 's2', NOW);
    const snapshot = JSON.stringify(run);
    playHand(data, run, ids(run, 3), NOW);
    discardCards(data, run, ids(run, 3));
    expect(JSON.stringify(run)).toBe(snapshot);
  });

  it('discarding replaces cards and uses a discard', () => {
    const run = createRun(data, 's3', NOW);
    const next = discardCards(data, run, ids(run, 4));
    expect(next.hand).toHaveLength(data.rules.handSize);
    expect(next.discardsRemaining).toBe(run.discardsRemaining - 1);
    expect(next.discardedThisRound).toBe(4);
    expect(next.discardedSinceLastHand).toBe(true);
  });

  it('enforces the rules', () => {
    const run = createRun(data, 's4', NOW);
    expect(() => playHand(data, run, [], NOW)).toThrow(RuleError);
    expect(() => playHand(data, run, ids(run, 6), NOW)).toThrow(RuleError);
    expect(() => playHand(data, run, ['nope'], NOW)).toThrow(RuleError);
    let r = run;
    for (let i = 0; i < data.rules.discardsPerRound; i++) r = discardCards(data, r, ids(r, 1));
    expect(() => discardCards(data, r, ids(r, 1))).toThrow(RuleError);
  });

  it('loses when plays run out below target', () => {
    let run = createRun(impossible, 'lose', NOW);
    for (let i = 0; i < data.rules.playsPerRound; i++) run = playHand(impossible, run, ids(run, 1), NOW + i).run;
    expect(run.phase).toBe('lost');
    expect(run.stats.endedAt).toBe(NOW + 2);
    expect(() => playHand(impossible, run, ids(run, 1), NOW)).toThrow(RuleError);
  });

  it('offers upgrades after a cleared round and wins after the last', () => {
    let run = createRun(easy, 'win', NOW);
    for (let round = 1; round <= 5; round++) {
      expect(run.round).toBe(round);
      run = playHand(easy, run, ids(run, 1), NOW).run;
      if (round < 5) {
        expect(run.phase).toBe('choosing_upgrade');
        expect(run.offer).toHaveLength(3);
        run = chooseUpgrade(easy, run, run.offer![0]);
        expect(run.upgrades).toHaveLength(round);
        expect(run.playsRemaining).toBe(data.rules.playsPerRound);
      }
    }
    expect(run.phase).toBe('won');
    expect(run.roundsCleared).toBe(5);
  });

  it('a short run (a stack pickup) is won after its own number of rounds', () => {
    let run = createRun(easy, 'stack', NOW, { challenge: { id: 'stack:x', rounds: 2 } });
    run = playHand(easy, run, ids(run, 1), NOW).run;
    expect(run.phase).toBe('choosing_upgrade');
    run = chooseUpgrade(easy, run, run.offer![0]);
    run = playHand(easy, run, ids(run, 1), NOW).run;
    expect(run.phase).toBe('won');
    expect(run.roundsCleared).toBe(2);
  });

  it('can skip an upgrade and rejects unoffered ones', () => {
    const start = createRun(easy, "skip", NOW);
    let run = playHand(easy, start, ids(start, 1), NOW).run;
    expect(() => chooseUpgrade(easy, run, 'not-offered')).toThrow(RuleError);
    run = chooseUpgrade(easy, run, null);
    expect(run.upgrades).toEqual([]);
    expect(run.round).toBe(2);
  });

  it('Overclock makes hands cost two plays', () => {
    let run: RunState = { ...createRun(impossible, 'oc', NOW), upgrades: ['overclock'] };
    expect(playCost(impossible, run)).toBe(2);
    run = playHand(impossible, run, ids(run, 1), NOW).run;
    expect(run.playsRemaining).toBe(1);
    expect(playCost(impossible, run)).toBe(1);
  });

  it('deals the same cards to everyone with the same seed, whatever they play', () => {
    // Two players, same seed, different choices in round 1.
    let a = createRun(easy, 'shared', NOW);
    let b = createRun(easy, 'shared', NOW);
    a = playHand(easy, a, ids(a, 1), NOW).run;
    b = discardCards(easy, b, ids(b, 5));
    b = playHand(easy, b, ids(b, 5), NOW).run;
    expect(a.offer).toEqual(b.offer);
    a = chooseUpgrade(easy, a, a.offer![0]);
    b = chooseUpgrade(easy, b, null);
    expect(a.hand).toEqual(b.hand);
    expect(a.drawPile).toEqual(b.drawPile);
  });

  it('starts challenge runs with their fixed conditions', () => {
    const run = createRun(data, 'park', NOW, { challenge: { id: 'great-shuffle', startingUpgrades: ['wildfire'] } });
    expect(run.challenge?.id).toBe('great-shuffle');
    expect(run.upgrades).toEqual(['wildfire']);
    expect(() => createRun(data, 'x', NOW, { challenge: { id: 'c', startingUpgrades: ['nope'] } })).toThrow();
  });

  it('survives a JSON save/restore round trip', () => {
    const run = createRun(data, 'save', NOW);
    const restored = JSON.parse(JSON.stringify(run)) as RunState;
    const a = playHand(data, run, ids(run, 2), NOW);
    const b = playHand(data, restored, ids(restored, 2), NOW);
    expect(b).toEqual(a);
  });
});

describe('upgrade offers', () => {
  it('never offers owned upgrades or duplicates', () => {
    for (let s = 0; s < 200; s++) {
      const owned = ['greed', 'echo'];
      const { offer } = drawUpgradeOffer(data, owned, s);
      expect(offer).toHaveLength(3);
      expect(new Set(offer).size).toBe(3);
      expect(offer.some((id) => owned.includes(id))).toBe(false);
    }
  });

  it('respects rarity weights', () => {
    const counts: Record<string, number> = {};
    for (let s = 0; s < 3000; s++) {
      for (const id of drawUpgradeOffer(data, [], s * 7919).offer) {
        const rarity = data.upgrades.find((u) => u.id === id)!.rarity;
        counts[rarity] = (counts[rarity] ?? 0) + 1;
      }
    }
    expect(counts.common).toBeGreaterThan(counts.uncommon);
    expect(counts.uncommon).toBeGreaterThan(counts.rare);
    expect(counts.rare).toBeGreaterThan(counts.legendary);
  });

  describe('a family (the suit cards)', () => {
    const suits = data.upgrades.filter((u) => u.family === 'suit').map((u) => u.id);
    /** How many offers out of 4000 hold each card, given what's owned. */
    const tally = (owned: string[]) => {
      const n: Record<string, number> = {};
      for (let s = 0; s < 4000; s++) for (const id of drawUpgradeOffer(data, owned, s * 7919).offer) n[id] = (n[id] ?? 0) + 1;
      return n;
    };
    const suitCount = (n: Record<string, number>) => suits.reduce((a, id) => a + (n[id] ?? 0), 0);

    it('has four members of one rarity', () => {
      expect(suits.sort()).toEqual(['combo_club', 'diamond_cut', 'got_in_spades', 'wildfire']);
      expect(new Set(data.upgrades.filter((u) => u.family === 'suit').map((u) => u.rarity)).size).toBe(1);
    });

    it('never puts two of its cards in one offer', () => {
      for (let s = 0; s < 2000; s++) expect(drawUpgradeOffer(data, [], s).offer.filter((id) => suits.includes(id)).length).toBeLessThanOrEqual(1);
    });

    it('comes up together about as often as one other common card, each member a quarter of that', () => {
      const n = tally([]);
      for (const other of ['greed', 'glitch']) {
        expect(suitCount(n) / n[other]).toBeGreaterThan(0.85);
        expect(suitCount(n) / n[other]).toBeLessThan(1.15);
      }
      for (const id of suits) expect(n[id] / suitCount(n)).toBeGreaterThan(0.18);
    });

    it('is not made likelier by holding one of its own members', () => {
      // With Wildfire held, the other three still come up as often as one common card (boosted, they'd be about 1.6×).
      const n = tally(['wildfire']);
      expect(suitCount(n) / n.greed).toBeGreaterThan(0.85);
      expect(suitCount(n) / n.greed).toBeLessThan(1.15);
    });
  });
});

describe('where the cards are', () => {
  it('tracks every card through a round: in the deck, in the hand, then played or discarded', () => {
    let run = createRun(data, 'places', NOW);
    let places = cardPlaces(run);
    expect(Object.keys(places)).toHaveLength(52);
    expect(Object.values(places).filter((p) => p === 'hand')).toHaveLength(data.rules.handSize);
    expect(Object.values(places).filter((p) => p === 'deck')).toHaveLength(52 - data.rules.handSize);

    const tossed = ids(run, 2);
    run = discardCards(data, run, tossed);
    places = cardPlaces(run);
    expect(tossed.map((id) => places[id])).toEqual(['used', 'used']);
    expect(Object.values(places).filter((p) => p === 'deck')).toHaveLength(52 - data.rules.handSize - 2);
  });
});

describe('a run with no deck (Street Deal)', () => {
  it('starts with the given hand, never draws, and takes its own number of plays', () => {
    const run = createRun(data, 's', 0, { challenge: { id: 'x', scoreAttack: true, plays: 2 }, hand: cards('Ah Kd') });
    expect(run).toMatchObject({ drawPile: [], discardsRemaining: 0, playsRemaining: 2 });
    expect(run.hand.map((c) => c.id)).toEqual(['Ah', 'Kd']);
    const after = playHand(data, run, ['Ah'], 1).run;
    expect(after.hand.map((c) => c.id)).toEqual(['Kd']);
  });

  it('releases cards as a discard, without drawing or spending one', () => {
    const run = createRun(data, 's', 0, { hand: cards('Ah Kd 2c') });
    const after = releaseCards(run, ['Kd']);
    expect(after.hand.map((c) => c.id)).toEqual(['Ah', '2c']);
    expect(after).toMatchObject({ discardedThisRound: 1, discardedSinceLastHand: true, discardsRemaining: 0 });
    expect(() => releaseCards(run, ['Qs'])).toThrow(RuleError);
  });
});
