import { cardId, DEFAULT_GAME_DATA, scoreHand, type Rank, type Suit } from '@/game';
import type { ChallengeDefinition } from '../types';
import type { ChallengeProgress, TierProgress } from './progress';

/**
 * What a challenge's reached goals hold for this player, for the payout
 * screen ("The house pays out"):
 * - `claim`: cards they can claim now;
 * - `join`: cards still to claim, but they haven't added a run yet (only while the challenge takes runs);
 * - `gone`: every card of the goals reached went to others.
 * Null when no goal is reached, or every reached goal's card is already theirs.
 */
export type Payout = { kind: 'claim' | 'join' | 'gone'; tiers: TierProgress[] };

export function payoutOf(progress: ChallengeProgress | null): Payout | null {
  const open = progress?.tiers.filter((t) => t.reached && !t.mine) ?? [];
  if (!progress || !open.length) return null;
  const claim = open.filter((t) => t.canCollect);
  if (claim.length) return { kind: 'claim', tiers: claim };
  const left = open.filter((t) => t.left > 0);
  if (!left.length) return { kind: 'gone', tiers: open };
  return !progress.me?.runs && progress.open ? { kind: 'join', tiers: left } : null;
}

/**
 * The player's payout, once it can be told: undefined until their identity
 * (`did`, undefined until known) is known and the progress is read for it.
 */
export function playerPayout(progress: ChallengeProgress | null, did: string | null | undefined): Payout | null | undefined {
  if (did === undefined || !progress || (did && !progress.me)) return undefined;
  return payoutOf(progress);
}

/** A payout's keys, to show it by itself only once per goal and kind (an invitation, then the claim). */
export function payoutKeys(def: ChallengeDefinition, payout: Payout): string[] {
  return payout.tiers.map((t) => `${def.id}:${t.tier.pool}:${payout.kind}`);
}

/** Cards left in a payout's goals: "162 of 200 left", or "183 cards left" across two. */
export function payoutLeft(payout: Payout): string {
  const [first, ...more] = payout.tiers;
  return more.length ? `${payout.tiers.reduce((a, t) => a + t.left, 0)} cards left` : `${first.left} of ${first.tier.supply} left`;
}

/** What a pair of the reward's rank scores with and without the reward variant (real engine numbers). */
export function rewardExample(rank: Rank, suit: Suit, variant: string): { plain: number; withReward: number } {
  const other: Suit = suit === 'spades' ? 'clubs' : 'spades';
  const pair = (v?: string) => [
    { id: cardId(rank, suit), rank, suit, ...(v ? { variant: v } : {}) },
    { id: cardId(rank, other), rank, suit: other },
  ];
  const ctx = { upgrades: [], discardedThisRound: 0, discardedSinceLastHand: false, roundsCleared: 0, rngState: 1 };
  return { plain: scoreHand(DEFAULT_GAME_DATA, pair(), ctx).score, withReward: scoreHand(DEFAULT_GAME_DATA, pair(variant), ctx).score };
}
