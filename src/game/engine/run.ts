import type { DeckVariants, GameData, PlayingCard, RunChallenge, RunState, ScoreChance, ScoreResult } from '../types';
import { cardFromId, createDeck } from './cards';
import { getUpgrade, getVariant, resolveEffects, sumRule } from './modifiers';
import { Rng, seedToState } from './random';
import { scoreHand } from './scoring';
import { drawUpgradeOffer } from './upgrades';

/**
 * The run state machine. Every function is pure: it takes a RunState and
 * returns a new one, never mutating its input. Time is passed in so the
 * engine stays deterministic and testable.
 */

export class RuleError extends Error {}

export interface CreateRunOptions {
  challenge?: RunChallenge;
  /** The player's own collected variants (Arcade runs). */
  personalVariants?: DeckVariants;
  /** The backs of the player's own cards (cosmetic: shown, never scored). Other cards are Classic. */
  cardBacks?: Record<string, string>;
  /**
   * No deck: the run starts with exactly these cards in hand and never draws or
   * discards (a Street Deal day, whose cards are picked up on the map). One round.
   */
  hand?: PlayingCard[];
}

/** Whether this version of the game has a variant (a retired one, such as Glass, no longer is). */
export const isKnownVariant = (data: GameData, id: string) => data.variants.some((v) => v.id === id);

/**
 * A saved run with any variant this version doesn't know made plain: its deck,
 * hand and draw pile, and its best hand. A retired variant (Glass) in a run saved
 * before the update would otherwise stop the run from scoring.
 */
export function withKnownVariants(data: GameData, run: RunState): RunState {
  const plain = (c: PlayingCard): PlayingCard => (!c.variant || isKnownVariant(data, c.variant) ? c : cardFromId(c.id)!);
  const best = run.stats.bestHand;
  return {
    ...run,
    deckVariants: Object.fromEntries(Object.entries(run.deckVariants).filter(([, v]) => isKnownVariant(data, v))),
    hand: run.hand.map(plain),
    drawPile: run.drawPile.map(plain),
    stats: { ...run.stats, bestHand: best ? { ...best, cards: best.cards.map(plain) } : null },
  };
}

/** Which variants a run's deck uses: a challenge's fixed set, unless it allows personal ones. */
export function resolveDeckVariants(data: GameData, options: CreateRunOptions): DeckVariants {
  const { challenge, personalVariants = {} } = options;
  if ((!challenge || challenge.allowPersonalVariants) && Object.keys(personalVariants).length > data.rules.variantSlots)
    throw new RuleError(`A deck carries at most ${data.rules.variantSlots} variants`);
  const chosen = challenge
    ? { ...(challenge.allowPersonalVariants ? personalVariants : {}), ...(challenge.variants ?? {}) }
    : { ...personalVariants };
  for (const [id, variant] of Object.entries(chosen)) {
    const card = cardFromId(id);
    if (!card) throw new RuleError(`Unknown card ${id}`);
    const def = getVariant(data, variant);
    if (def.ranks && !def.ranks.includes(card.rank)) throw new RuleError(`${def.name} can't be on ${id}`);
  }
  return chosen;
}

export function createRun(data: GameData, seed: string, now: number, options: CreateRunOptions = {}): RunState {
  const challenge = options.challenge ?? null;
  for (const id of challenge?.startingUpgrades ?? []) getUpgrade(data, id); // validate
  const base: RunState = {
    version: 1,
    id: `${seed}-${now.toString(36)}`,
    seed,
    rngState: seedToState(`${seed}:effects`),
    challenge,
    deckVariants: resolveDeckVariants(data, options),
    // Only the player's own cards bring their backs; a challenge's fixed deck is all Classic.
    ...(options.cardBacks && (!challenge || challenge.allowPersonalVariants) ? { cardBacks: { ...options.cardBacks } } : {}),
    round: 0,
    roundScore: 0,
    targetScore: 0,
    totalScore: 0,
    playsRemaining: 0,
    discardsRemaining: 0,
    drawPile: [],
    hand: [],
    upgrades: [...(challenge?.startingUpgrades ?? [])],
    offer: null,
    discardedThisRound: 0,
    discardedSinceLastHand: false,
    roundsCleared: 0,
    phase: 'playing',
    stats: {
      handsPlayed: 0,
      cardsDiscarded: 0,
      bestHand: null,
      handTypeCounts: {},
      startedAt: now,
      endedAt: null,
    },
  };
  const started = startRound(data, base, 1);
  return options.hand ? { ...started, hand: [...options.hand], drawPile: [], discardsRemaining: 0 } : started;
}

/** Rounds in this run: the game's rounds, or fewer when the run says so (a stack's pickup run plays two). */
export function totalRounds(data: GameData, run?: Pick<RunState, 'challenge'>): number {
  const all = data.rules.roundTargets.length;
  const n = run?.challenge?.rounds;
  return n && n > 0 ? Math.min(n, all) : all;
}

/** Each round starts from a freshly shuffled full deck. */
function startRound(data: GameData, run: RunState, round: number): RunState {
  const deck = new Rng(seedToState(`${run.seed}:deck:${round}`)).shuffle(createDeck(run.deckVariants));
  const hand = deck.slice(0, data.rules.handSize);
  return {
    ...run,
    round,
    roundScore: 0,
    targetScore: data.rules.roundTargets[round - 1],
    playsRemaining: run.challenge?.plays ?? data.rules.playsPerRound,
    discardsRemaining: data.rules.discardsPerRound,
    drawPile: deck.slice(data.rules.handSize),
    hand,
    offer: null,
    discardedThisRound: 0,
    discardedSinceLastHand: false,
    phase: 'playing',
  };
}

function pickFromHand(run: RunState, cardIds: readonly string[], max: number): PlayingCard[] {
  if (run.phase !== 'playing') throw new RuleError('The round is not in progress');
  const unique = [...new Set(cardIds)];
  if (unique.length === 0) throw new RuleError('Select at least one card');
  if (unique.length > max) throw new RuleError(`Select at most ${max} cards`);
  // Keep the player's selection order: it is the scoring order.
  return unique.map((id) => {
    const card = run.hand.find((c) => c.id === id);
    if (!card) throw new RuleError(`Card ${id} is not in your hand`);
    return card;
  });
}

function refill(data: GameData, hand: PlayingCard[], drawPile: PlayingCard[]) {
  const need = Math.max(0, data.rules.handSize - hand.length);
  return { hand: [...hand, ...drawPile.slice(0, need)], drawPile: drawPile.slice(need) };
}

/** What a selection would score, without changing the run. Null if it couldn't be played. */
export function previewHand(data: GameData, run: RunState, cardIds: readonly string[], chances?: ScoreChance[]): ScoreResult | null {
  try {
    return scoreHand(data, pickFromHand(run, cardIds, data.rules.maxCardsPerPlay), run, chances);
  } catch (err) {
    if (err instanceof RuleError) return null;
    throw err;
  }
}

/**
 * A selection's score, step by step, counting only what's certain, plus the
 * chance effects that could still change it when played. Safe to show before
 * playing: it doesn't reveal how the luck will fall. Null if it couldn't be played.
 */
export function breakdownHand(data: GameData, run: RunState, cardIds: readonly string[]): { result: ScoreResult; chances: ScoreChance[] } | null {
  const chances: ScoreChance[] = [];
  const result = previewHand(data, run, cardIds, chances);
  return result ? { result, chances } : null;
}

/** How many plays the next hand will use (Overclock makes hands cost more). */
export function playCost(data: GameData, run: RunState): number {
  const extra = sumRule(resolveEffects(data, run.upgrades), 'extra_play_cost');
  return Math.min(run.playsRemaining, 1 + extra);
}

export function playHand(
  data: GameData,
  run: RunState,
  cardIds: readonly string[],
  now: number,
): { run: RunState; result: ScoreResult } {
  if (run.playsRemaining <= 0) throw new RuleError('No plays remaining');
  const played = pickFromHand(run, cardIds, data.rules.maxCardsPerPlay);
  const result = scoreHand(data, played, run);

  const remaining = run.hand.filter((c) => !played.includes(c));
  const { hand, drawPile } = refill(data, remaining, run.drawPile);
  const best = run.stats.bestHand;

  let next: RunState = {
    ...run,
    rngState: result.rngState,
    hand,
    drawPile,
    roundScore: run.roundScore + result.score,
    totalScore: run.totalScore + result.score,
    playsRemaining: run.playsRemaining - playCost(data, run),
    discardedSinceLastHand: false,
    stats: {
      ...run.stats,
      handsPlayed: run.stats.handsPlayed + 1,
      handTypeCounts: {
        ...run.stats.handTypeCounts,
        [result.handType]: (run.stats.handTypeCounts[result.handType] ?? 0) + 1,
      },
      bestHand:
        !best || result.score > best.score
          ? { score: result.score, handType: result.handType, cards: played }
          : best,
    },
  };

  if (next.challenge?.scoreAttack) {
    // A raid run: every hand counts, and running out of hands finishes it.
    if (next.playsRemaining <= 0) next = { ...next, phase: 'won', stats: { ...next.stats, endedAt: now } };
  } else if (next.roundScore >= next.targetScore) {
    next = { ...next, roundsCleared: next.roundsCleared + 1 };
    if (next.round >= totalRounds(data, next)) {
      next = { ...next, phase: 'won', stats: { ...next.stats, endedAt: now } };
    } else {
      const { offer } = drawUpgradeOffer(data, next.upgrades, seedToState(`${next.seed}:offer:${next.round}`));
      const full = next.upgrades.length >= data.rules.maxUpgrades || offer.length === 0;
      next = full ? startRound(data, next, next.round + 1) : { ...next, offer, phase: 'choosing_upgrade' };
    }
  } else if (next.playsRemaining <= 0) {
    next = { ...next, phase: 'lost', stats: { ...next.stats, endedAt: now } };
  }
  return { run: next, result };
}

export function discardCards(data: GameData, run: RunState, cardIds: readonly string[]): RunState {
  if (run.discardsRemaining <= 0) throw new RuleError('No discards remaining');
  const released = releaseCards(run, pickFromHand(run, cardIds, data.rules.maxCardsPerDiscard).map((c) => c.id));
  const { hand, drawPile } = refill(data, released.hand, run.drawPile);
  return { ...released, hand, drawPile, discardsRemaining: run.discardsRemaining - 1 };
}

/**
 * Cards leave the hand as a discard, without drawing others or spending a
 * discard: what Recycler and Double Down count. A discard is this plus a
 * refill; a Street Deal card let go is just this.
 */
export function releaseCards(run: RunState, cardIds: readonly string[]): RunState {
  const gone = run.hand.filter((c) => cardIds.includes(c.id));
  if (gone.length !== new Set(cardIds).size) throw new RuleError('Those cards are not all in your hand');
  return {
    ...run,
    hand: run.hand.filter((c) => !gone.includes(c)),
    discardedThisRound: run.discardedThisRound + gone.length,
    discardedSinceLastHand: true,
    stats: { ...run.stats, cardsDiscarded: run.stats.cardsDiscarded + gone.length },
  };
}

/** Where a card is this round: still to draw, in the hand, or played or discarded. */
export type CardPlace = 'deck' | 'hand' | 'used';

/** Every one of the 52 cards by id, with where it is this round (each round deals a fresh deck). */
export function cardPlaces(run: Pick<RunState, 'drawPile' | 'hand'>): Record<string, CardPlace> {
  const places: Record<string, CardPlace> = {};
  for (const c of createDeck()) places[c.id] = 'used';
  for (const c of run.drawPile) places[c.id] = 'deck';
  for (const c of run.hand) places[c.id] = 'hand';
  return places;
}

/** Take an offered upgrade (or skip with null) and start the next round. */
export function chooseUpgrade(data: GameData, run: RunState, upgradeId: string | null): RunState {
  if (run.phase !== 'choosing_upgrade' || !run.offer) throw new RuleError('No upgrade to choose');
  if (upgradeId !== null && !run.offer.includes(upgradeId)) throw new RuleError('That upgrade was not offered');
  const upgrades = upgradeId ? [...run.upgrades, upgradeId] : run.upgrades;
  return startRound(data, { ...run, upgrades }, run.round + 1);
}

