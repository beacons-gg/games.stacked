import type { GameData, HandBonus, PlayingCard, RunState, ScoreChance, ScoreResult, ScoreStep, UpgradeDefinition } from '../types';
import { cardLabel } from './cards';
import { evaluateHand, longestRankRun } from './hands';
import { getVariant, matchesCard, matchesHand, resolveEffects, sumRule } from './modifiers';
import { Rng } from './random';

/** The run context that scoring effects can read. A RunState satisfies it. */
export type ScoreContext = Pick<RunState, 'upgrades' | 'discardedThisRound' | 'discardedSinceLastHand' | 'roundsCleared' | 'rngState'> & {
  /** No bonus card offer can come after this hand (a raid, a Street Deal day, the last round, a full set): Glass doesn't shatter. */
  noOffersLeft?: boolean;
};

/**
 * Score a played hand. Pure: same inputs, same result, including any random
 * upgrade effects (they draw from ctx.rngState and return the new state).
 *
 * Pipeline, always in this order:
 *  1. Determine the combination → base chips and mult.
 *  2. Each scoring card, in play order (plus retriggers, and a Lucky extra):
 *     card chips (rerolled / multiplied), its variant's bonus, then per-card upgrade bonuses;
 *     then a Glass card may shatter (and make the next offer rarer).
 *  3. Hand-level additive bonuses, in upgrade order.
 *  4. Multipliers: card variants' (play order), then hand-level ones (upgrade order).
 *  5. score = floor(chips × mult).
 *
 * Given `chances`, only what's certain is scored: chance effects (Lucky, Glass,
 * Glitch, Chaos) don't fire and are listed there instead, so a breakdown shown
 * before playing doesn't give away the luck already decided by the run's seed.
 */
export function scoreHand(
  data: GameData,
  played: readonly PlayingCard[],
  ctx: ScoreContext,
  chances?: ScoreChance[],
): ScoreResult {
  const effects = resolveEffects(data, ctx.upgrades);
  const rng = new Rng(ctx.rngState);
  /** In a breakdown: note a chance effect (once each) and report that it doesn't fire. */
  const certainOnly = (chance: ScoreChance) => {
    if (!chances) return false;
    if (!chances.some((c) => c.source === chance.source && c.cardId === chance.cardId)) chances.push(chance);
    return true;
  };
  const upgradeChance = (u: UpgradeDefinition): ScoreChance => ({ source: u.id, name: u.name, description: u.description });
  const evaluation = evaluateHand(played, { flushWildcards: sumRule(effects, 'flush_wildcards') });
  const def = data.hands[evaluation.handType];

  let chips = def.chips;
  let mult = def.mult;
  const steps: ScoreStep[] = [];
  const push = (step: Omit<ScoreStep, 'chipsAfter' | 'multAfter'>) => {
    if (step.chips) chips += step.chips;
    if (step.mult) mult += step.mult;
    if (step.xmult) mult *= step.xmult;
    steps.push({ ...step, chipsAfter: chips, multAfter: mult });
  };
  steps.push({ source: 'base', label: def.name, chipsAfter: chips, multAfter: mult });

  const scoring = evaluation.scoringCards;

  // Rerolled card values (Glitch): pick the target cards up front, a different
  // card for each reroll while there are cards left (Glitch + Mirror = two).
  const rerolls = new Map<string, { value: number; upgradeId: string }>();
  for (const { upgrade, effect } of effects) {
    if (effect.type !== 'reroll_card_chips' || scoring.length === 0 || certainOnly(upgradeChance(upgrade))) continue;
    const fresh = scoring.filter((c) => !rerolls.has(c.id));
    const pool = fresh.length ? fresh : scoring;
    const target = pool[rng.int(0, pool.length - 1)];
    rerolls.set(target.id, { value: rng.int(effect.min, effect.max), upgradeId: upgrade.id });
  }

  // Retriggers (Echo).
  const extraTriggers = new Map<string, number>();
  for (const { effect } of effects) {
    if (effect.type !== 'retrigger' || scoring.length === 0) continue;
    const target = effect.target === 'first' ? scoring[0] : scoring[scoring.length - 1];
    extraTriggers.set(target.id, (extraTriggers.get(target.id) ?? 0) + effect.times);
  }

  // 2. Per-card scoring.
  const shattered: string[] = [];
  let offerBoost = 0;
  /** Variant multipliers wait for step 4, so they multiply every additive bonus. */
  const variantX: { source: string; label: string; cardId: string; factor: number }[] = [];
  for (const card of scoring) {
    const variant = card.variant ? getVariant(data, card.variant) : null;
    const variantLabel = variant ? `${variant.name} ${cardLabel(card)}` : '';
    const variantSource = variant ? `variant:${variant.id}` : '';
    const variantChance = () => ({ source: variantSource, name: variantLabel, description: variant!.description, cardId: card.id });
    let triggers = 1 + (extraTriggers.get(card.id) ?? 0);
    // Lucky: one roll per hand for the card itself (an Echo retrigger doesn't roll again).
    const lucky = variant?.effects.find((e) => e.type === 'retrigger_chance');
    const luckyHit = !!lucky && !certainOnly(variantChance()) && rng.next() < lucky.chance;
    if (luckyHit) triggers += 1;
    for (let t = 0; t < triggers; t++) {
      const isLucky = luckyHit && t === triggers - 1;
      const reroll = rerolls.get(card.id);
      let value = reroll ? reroll.value : data.rules.cardChips[card.rank];
      for (const { effect } of effects) {
        if (effect.type === 'card_chip_factor' && matchesCard(card, effect.filter)) value *= effect.factor;
      }
      push({
        source: reroll ? reroll.upgradeId : 'card',
        label: isLucky ? `Lucky! ${cardLabel(card)} again` : t === 0 ? cardLabel(card) : `${cardLabel(card)} again`,
        cardId: card.id,
        chips: value,
        ...(isLucky ? { event: 'lucky' as const } : {}),
      });
      for (const effect of variant?.effects ?? []) {
        const step = { source: variantSource, label: variantLabel, cardId: card.id };
        if (effect.type === 'card_chips') push({ ...step, chips: effect.amount });
        else if (effect.type === 'card_mult') push({ ...step, mult: effect.amount });
        else if (effect.type === 'card_xmult') variantX.push({ ...step, factor: effect.factor });
        else if (effect.type === 'mult_per_other_scoring_suit') {
          const others = scoring.filter((o) => o.id !== card.id && o.suit === effect.suit).length;
          if (others > 0) push({ ...step, mult: effect.amount * others });
        }
      }
      for (const { upgrade, effect } of effects) {
        if (effect.type === 'card_chips' && matchesCard(card, effect.filter))
          push({ source: upgrade.id, label: upgrade.name, cardId: card.id, chips: effect.amount });
        else if (effect.type === 'card_mult' && matchesCard(card, effect.filter))
          push({ source: upgrade.id, label: upgrade.name, cardId: card.id, mult: effect.amount });
      }
    }
    // Glass: after the card has scored, it may shatter (gone for the rest of the run, and the next offer is rarer).
    // With no offer left to make rarer it stays whole, but it still rolls, so the hand's later rolls land the same.
    const glass = variant?.effects.find((e) => e.type === 'shatter_chance');
    if (glass && !certainOnly(variantChance()) && rng.next() < glass.chance && !ctx.noOffersLeft) {
      shattered.push(card.id);
      offerBoost += glass.offerBoost;
      push({ source: variantSource, label: `${variantLabel} shattered`, cardId: card.id, event: 'shatter' });
    }
  }

  // 3. Hand-level additive bonuses.
  const deferredX: { upgradeId: string; label: string; factor: number }[] = [];
  const applyBonus = (upgrade: UpgradeDefinition, bonus: HandBonus, label: string) => {
    if (!matchesHand(bonus.filter, evaluation.handType, played.length)) return;
    if (bonus.type === 'hand_chips') push({ source: upgrade.id, label, chips: bonus.amount });
    if (bonus.type === 'hand_mult') push({ source: upgrade.id, label, mult: bonus.amount });
    if (bonus.type === 'hand_xmult') deferredX.push({ upgradeId: upgrade.id, label, factor: bonus.factor });
  };

  for (const { upgrade, effect } of effects) {
    switch (effect.type) {
      case 'hand_chips':
      case 'hand_mult':
      case 'hand_xmult':
        applyBonus(upgrade, effect, upgrade.name);
        break;
      case 'chips_per_discarded_card':
        if (ctx.discardedThisRound > 0)
          push({ source: upgrade.id, label: upgrade.name, chips: effect.amount * ctx.discardedThisRound });
        break;
      case 'mult_per_round_cleared':
        if (ctx.roundsCleared > 0)
          push({ source: upgrade.id, label: upgrade.name, mult: effect.amount * ctx.roundsCleared });
        break;
      case 'mult_per_unplayed_slot': {
        const unplayed = data.rules.maxCardsPerPlay - played.length;
        if (unplayed > 0) push({ source: upgrade.id, label: upgrade.name, mult: effect.amount * unplayed });
        break;
      }
      case 'chips_per_run_card': {
        const run = longestRankRun(played);
        if (run.length >= effect.minRunLength)
          push({ source: upgrade.id, label: upgrade.name, chips: effect.amount * run.cards.length });
        break;
      }
      case 'random_bonus': {
        if (certainOnly(upgradeChance(upgrade))) break;
        const pick = rng.weightedIndex(effect.options.map((o) => o.weight));
        if (pick >= 0) {
          const option = effect.options[pick];
          applyBonus(upgrade, option.bonus, `${upgrade.name}: ${option.label}`);
        }
        break;
      }
      case 'xmult_after_discard':
        if (ctx.discardedSinceLastHand)
          deferredX.push({ upgradeId: upgrade.id, label: upgrade.name, factor: effect.factor });
        break;
      default:
        break;
    }
  }

  // 4. Multipliers: the cards' own (Glass, Gilded) in play order, then special cards'.
  for (const x of variantX) push({ source: x.source, label: x.label, cardId: x.cardId, xmult: x.factor });
  for (const x of deferredX) push({ source: x.upgradeId, label: x.label, xmult: x.factor });

  return {
    ...evaluation,
    handName: def.name,
    played: played.slice(),
    chips,
    mult,
    score: Math.floor(chips * mult),
    steps,
    rngState: rng.state,
    shattered,
    offerBoost,
  };
}
