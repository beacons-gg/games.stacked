/**
 * Objectives and achievements: small goals that reward trying things.
 * Definitions are data (src/progress/data.ts); this module turns game events
 * into progress, purely, so it is easy to test and replay.
 *
 * Progress is tracked on the device and is not verified by anyone: rewards are
 * device cards (Arcade-only), never shared-world claims.
 */
import { Rng, seedToState, type HandTypeId, type Rank, type Rarity, type RunState, type ScoreResult, type Suit } from '@/game';

export type ObjectiveRequirement =
  /** One hand scoring at least `min` (optionally of these hand types). */
  | { type: 'hand_score'; min: number; handTypes?: HandTypeId[] }
  /** One scored hand with at least `count` scoring cards matching suits/ranks. */
  | { type: 'hand_cards'; count: number; suits?: Suit[]; ranks?: Rank[] }
  /** Score a hand of this type (or any of these types: a Straight Flush is also a Straight). */
  | { type: 'hand_played'; handType: HandTypeId | HandTypeId[] }
  /** Score `count` cards matching ranks/suits within one run, across any number of hands. */
  | { type: 'cards_scored_in_run'; count: number; suits?: Suit[]; ranks?: Rank[] }
  /** Finish (win or lose) `count` runs. */
  | { type: 'runs_finished'; count: number }
  /** Win `count` runs. */
  | { type: 'runs_won'; count: number }
  /** Win a run under conditions. */
  | { type: 'run_won'; noDiscards?: boolean; standardDeck?: boolean }
  /** Score with `distinct` different card variants within one run. */
  | { type: 'variants_scored_in_run'; distinct: number }
  /** Hold `count` special cards at once. */
  | { type: 'upgrades_held'; count: number }
  /** Own a card variant of this rarity. */
  | { type: 'variant_owned'; rarity: Rarity }
  /** Contribute a run to a community challenge. */
  | { type: 'challenge_contributed' }
  /** Claim a card from `count` different card caches in the World. */
  | { type: 'caches_claimed'; count: number }
  /** Drop `count` cards in stacks on the map. */
  | { type: 'cards_dropped'; count: number };

export interface ObjectiveDefinition {
  id: string;
  name: string;
  description: string;
  category: 'daily' | 'achievement';
  requirement: ObjectiveRequirement;
  /** A pack (src/collection/packs.ts) opened as the reward; null for a badge only. */
  rewardPack: string | null;
  /** Only offer it to players who can do it: who own enough different variants (The Collector), or have a card to drop. */
  needs?: { variants?: number; droppable?: true };
}

export interface ObjectiveProgress {
  count: number;
  done: boolean;
  doneAt?: number;
  claimed: boolean;
  /** Per-run scratch (variants scored this run). */
  runId?: string;
  seen?: string[];
}

export type ProgressEvent =
  | { type: 'hand'; result: ScoreResult; run: RunState }
  | { type: 'run_end'; run: RunState }
  /** The player dropped a card in a stack. */
  | { type: 'card_dropped' }
  /** What the player has right now: checked when the board opens. */
  | { type: 'snapshot'; ownedRarities: Rarity[]; contributed: boolean; cachesClaimed: number };

/** How many times the requirement must be met. */
export function target(r: ObjectiveRequirement): number {
  if (r.type === 'runs_finished' || r.type === 'runs_won' || r.type === 'caches_claimed' || r.type === 'cards_dropped') return r.count;
  if (r.type === 'variants_scored_in_run') return r.distinct;
  if (r.type === 'cards_scored_in_run') return r.count;
  return 1;
}

export const emptyProgress = (): ObjectiveProgress => ({ count: 0, done: false, claimed: false });

/** Apply one event to one objective. Done objectives stay done; nothing ever counts twice. */
export function applyEvent(def: ObjectiveDefinition, p: ObjectiveProgress, e: ProgressEvent, now: number): ObjectiveProgress {
  if (p.done) return p;
  const req = def.requirement;
  const goal = target(req);
  const hit = (count: number, extra: Partial<ObjectiveProgress> = {}): ObjectiveProgress => {
    const c = Math.min(goal, count);
    return { ...p, ...extra, count: c, done: c >= goal, ...(c >= goal ? { doneAt: now } : {}) };
  };

  switch (req.type) {
    case 'hand_score':
      return e.type === 'hand' && e.result.score >= req.min && (!req.handTypes || req.handTypes.includes(e.result.handType)) ? hit(1) : p;
    case 'hand_cards': {
      if (e.type !== 'hand') return p;
      const matching = e.result.scoringCards.filter((c) => (!req.suits || req.suits.includes(c.suit)) && (!req.ranks || req.ranks.includes(c.rank)));
      return matching.length >= req.count ? hit(1) : p;
    }
    case 'hand_played':
      return e.type === 'hand' && ([] as HandTypeId[]).concat(req.handType).includes(e.result.handType) ? hit(1) : p;
    case 'cards_scored_in_run': {
      if (e.type !== 'hand') return p;
      const matching = e.result.scoringCards.filter((c) => (!req.suits || req.suits.includes(c.suit)) && (!req.ranks || req.ranks.includes(c.rank))).length;
      // Counts start again with each run.
      return hit((p.runId === e.run.id ? p.count : 0) + matching, { runId: e.run.id });
    }
    case 'runs_finished':
      return e.type === 'run_end' ? hit(p.count + 1) : p;
    case 'runs_won':
      return e.type === 'run_end' && e.run.phase === 'won' ? hit(p.count + 1) : p;
    case 'run_won': {
      if (e.type !== 'run_end' || e.run.phase !== 'won') return p;
      if (req.noDiscards && e.run.stats.cardsDiscarded > 0) return p;
      if (req.standardDeck && Object.keys(e.run.deckVariants).length > 0) return p;
      return hit(1);
    }
    case 'variants_scored_in_run': {
      if (e.type !== 'hand') return p;
      // Every variant card that's part of the scoring hand counts, whether or not its bonus fired
      // this time (Lucky without a hit, Inferno with no other heart).
      const scored = e.result.scoringCards.flatMap((c) => (c.variant ? [c.variant] : []));
      const seen = new Set(p.runId === e.run.id ? (p.seen ?? []) : []);
      scored.forEach((v) => seen.add(v));
      return hit(seen.size, { runId: e.run.id, seen: [...seen] });
    }
    case 'upgrades_held':
      return (e.type === 'hand' || e.type === 'run_end') && e.run.upgrades.length >= req.count ? hit(1) : p;
    case 'variant_owned':
      return e.type === 'snapshot' && e.ownedRarities.includes(req.rarity) ? hit(1) : p;
    case 'challenge_contributed':
      return e.type === 'snapshot' && e.contributed ? hit(1) : p;
    case 'caches_claimed':
      return e.type === 'snapshot' && e.cachesClaimed > p.count ? hit(e.cachesClaimed) : p;
    case 'cards_dropped':
      return e.type === 'card_dropped' ? hit(p.count + 1) : p;
  }
}

/** What a player has, for which daily objectives they can be offered. */
export interface PlayerCan {
  /** Different card variants owned. */
  variants: number;
  /** Has a card they could drop in a stack. */
  drop: boolean;
}

const canDo = (d: ObjectiveDefinition, p: PlayerCan) => (d.needs?.variants ?? 0) <= p.variants && (!d.needs?.droppable || p.drop);

/** Today's daily objectives: `count` from the pool the player can do, the same all day for this install. */
export function pickDaily(pool: readonly ObjectiveDefinition[], seed: string, count: number, player: PlayerCan): ObjectiveDefinition[] {
  const eligible = pool.filter((d) => canDo(d, player));
  return new Rng(seedToState(`${seed}:objectives`)).shuffle(eligible).slice(0, count);
}
