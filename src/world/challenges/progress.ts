import { normalizeBack } from '@/cosmetics/catalog';
import { DEFAULT_GAME_DATA, RANKS, SUITS, type Rank, type Suit } from '@/game';
import type { CardItemBirth, ChallengeDefinition, RewardTier } from '../types';

/** The subset of a Beacon room item STACKED reads. */
export interface RoomItem {
  unique: string;
  birth: Record<string, unknown>;
  owner?: string | null;
  mintedBy?: { id: string; sig: string };
  match?: { class?: string; levels?: Record<string, number> };
}

/** The subset of a challenge room's state STACKED reads. Reward pools sit under their pool names. */
export interface ChallengeRoomState {
  phase?: string;
  contents?: RoomItem[];
  contributors?: Record<string, string[]>;
  /** player DID → pool → uniques granted to them. */
  granted?: Record<string, Record<string, string[]>>;
  [pool: string]: unknown;
}

/** The items in one reward pool. */
export function poolItems(state: ChallengeRoomState | null | undefined, pool: string): RoomItem[] {
  const items = state?.[pool];
  return Array.isArray(items) ? (items as RoomItem[]) : [];
}

export interface TierProgress {
  tier: RewardTier;
  reached: boolean;
  /** Cards still unclaimed in this tier's pool. */
  left: number;
  /** The card this player holds from this tier, if any. */
  mine: RoomItem | null;
  /** This player can collect from this tier now. */
  canCollect: boolean;
}

export interface ChallengeProgress {
  total: number;
  /** The goal shown: the next tier not yet reached, or the last one. */
  goal: number;
  /** 0..1 towards `goal`. */
  fraction: number;
  /** The first tier (the challenge's goal) is reached. */
  goalReached: boolean;
  /** Every tier is reached. */
  allReached: boolean;
  open: boolean;
  upcoming: boolean;
  contributors: number;
  /** Cards left across all tiers. */
  rewardsLeft: number;
  tiers: TierProgress[];
  /** For the given player, when known. */
  me: { contributed: number; runs: number; collected: RoomItem[]; canCollect: boolean } | null;
}

const score = (item: RoomItem) => Number(item.match?.levels?.score ?? 0) || 0;

/** The room's contributions, each counted once (beacon.server#3 can store the same item twice). */
export function uniqueContents(state: ChallengeRoomState | null | undefined): RoomItem[] {
  const seen = new Set<string>();
  return (state?.contents ?? []).filter((i) => (seen.has(i.unique) ? false : (seen.add(i.unique), true)));
}

/**
 * Pure summary of a challenge room. Items are de-duplicated by `unique` so a
 * re-sent contribution (beacons-gg/beacon.server#3) is not shown twice, even
 * though the server's own goal formula currently counts it.
 */
export function summarizeChallenge(
  def: ChallengeDefinition,
  state: ChallengeRoomState | null | undefined,
  myDid?: string | null,
): ChallengeProgress {
  const contents = uniqueContents(state);
  const total = contents.reduce((a, i) => a + score(i), 0);
  const phase = state?.phase ?? 'open';
  const mine = myDid ? contents.filter((i) => i.owner === myDid) : [];

  const tiers = def.rewards.map((tier): TierProgress => {
    const items = poolItems(state, tier.pool);
    const grantedHere = myDid ? (state?.granted?.[myDid]?.[tier.pool] ?? []) : [];
    const owned = myDid ? (items.find((r) => r.owner === myDid || grantedHere.includes(r.unique)) ?? null) : null;
    const left = items.filter((r) => !r.owner).length;
    const reached = total >= tier.goal;
    return { tier, reached, left, mine: owned, canCollect: mine.length > 0 && reached && grantedHere.length === 0 && !owned && left > 0 };
  });

  const next = tiers.find((t) => !t.reached) ?? tiers[tiers.length - 1];
  const goal = next?.tier.goal ?? 0;
  const me: ChallengeProgress['me'] = myDid
    ? {
        contributed: mine.reduce((a, i) => a + score(i), 0),
        runs: mine.length,
        collected: tiers.flatMap((t) => (t.mine ? [t.mine] : [])),
        canCollect: tiers.some((t) => t.canCollect),
      }
    : null;

  return {
    total,
    goal,
    fraction: goal > 0 ? Math.min(1, total / goal) : 0,
    goalReached: tiers[0]?.reached ?? false,
    allReached: tiers.every((t) => t.reached),
    open: phase === 'open',
    upcoming: phase === 'upcoming',
    contributors: Object.keys(state?.contributors ?? {}).length,
    rewardsLeft: tiers.reduce((a, t) => a + t.left, 0),
    tiers,
    me,
  };
}

/** Validate a signed item's birth as a STACKED card collectible. Returns null if it isn't one. */
export function parseCardItem(birth: Record<string, unknown>): CardItemBirth | null {
  const { kind, rank, suit, variant, back } = birth as Partial<CardItemBirth>;
  if (kind !== 'card') return null;
  if (!RANKS.includes(rank as Rank) || !SUITS.includes(suit as Suit)) return null;
  if (typeof variant !== 'string' || !DEFAULT_GAME_DATA.variants.some((v) => v.id === variant)) return null;
  // An unknown back (from a newer app) shows as Classic; the signed birth keeps what it says.
  return { kind, rank: rank as Rank, suit: suit as Suit, variant, back: normalizeBack(back) };
}

/** The birth/match of a contribution item for a finished challenge run. */
export function contributionItem(def: ChallengeDefinition, run: { id: string; totalScore: number }) {
  const scoreValue = Math.max(0, Math.floor(run.totalScore));
  return {
    birth: { kind: 'run-score', challenge: def.id, run: run.id, score: scoreValue },
    match: { class: 'run-score', levels: { score: scoreValue } },
  };
}
