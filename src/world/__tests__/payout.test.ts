import { describe, expect, it } from 'vitest';
import { GREAT_SHUFFLE } from '../challenges/definitions';
import { payoutOf, playerPayout, rewardExample } from '../challenges/payout';
import { summarizeChallenge, type RoomItem } from '../challenges/progress';

// Two tiers: 1,000 and 2,000.
const def = {
  ...GREAT_SHUFFLE,
  rewards: [
    { ...GREAT_SHUFFLE.rewards[0], goal: 1000 },
    { ...GREAT_SHUFFLE.rewards[1], goal: 2000 },
  ],
};
const run = (unique: string, owner: string, score: number): RoomItem => ({ unique, owner, birth: { kind: 'run-score' }, match: { class: 'run-score', levels: { score } } });
const card = (pool: 0 | 1, unique: string, owner?: string): RoomItem => ({ unique, owner: owner ?? null, birth: { ...def.rewards[pool].card } });
const room = (runs: RoomItem[], tier1: RoomItem[], tier2: RoomItem[] = [card(1, 'b1')]) => ({ contents: runs, contributors: Object.fromEntries(runs.map((r) => [r.owner!, [r.unique]])), tier1, tier2 });
const kind = (state: ReturnType<typeof room>, me: string | null) => {
  const p = payoutOf(summarizeChallenge(def, state, me));
  return p && { kind: p.kind, pools: p.tiers.map((t) => t.tier.pool) };
};

describe('challenge payout', () => {
  it('has nothing to pay before the first goal', () => {
    expect(kind(room([run('r1', 'me', 900)], [card(0, 'a1')]), 'me')).toBeNull();
  });

  it('offers the card to a contributor, and only the goals reached', () => {
    expect(kind(room([run('r1', 'me', 1500)], [card(0, 'a1')]), 'me')).toEqual({ kind: 'claim', pools: ['tier1'] });
    expect(kind(room([run('r1', 'me', 2500)], [card(0, 'a1')]), 'me')).toEqual({ kind: 'claim', pools: ['tier1', 'tier2'] });
  });

  it('invites a player without a run (or an identity) to play for it', () => {
    expect(kind(room([run('r1', 'other', 1500)], [card(0, 'a1')]), 'me')).toEqual({ kind: 'join', pools: ['tier1'] });
    expect(kind(room([run('r1', 'other', 1500)], [card(0, 'a1')]), null)).toEqual({ kind: 'join', pools: ['tier1'] });
  });

  it('says so when every card went to others, and stays quiet once the card is yours', () => {
    expect(kind(room([run('r1', 'other', 1500)], [card(0, 'a1', 'other')]), 'me')).toEqual({ kind: 'gone', pools: ['tier1'] });
    expect(kind(room([run('r1', 'me', 1500)], [card(0, 'a1', 'me')]), 'me')).toBeNull();
  });

  it('scores the example pair with the real engine', () => {
    expect(rewardExample(7, 'hearts', 'foil')).toEqual({ plain: 48, withReward: 96 });
  });
});

describe('the player’s payout', () => {
  it('waits for the identity, and for the progress read for it', () => {
    const state = room([run('r1', 'me', 1500)], [card(0, 'a1')]);
    expect(playerPayout(summarizeChallenge(def, state, null), undefined)).toBeUndefined();
    // Read before the identity was known: not the player's yet.
    expect(playerPayout(summarizeChallenge(def, state, null), 'me')).toBeUndefined();
    expect(playerPayout(summarizeChallenge(def, state, 'me'), 'me')?.kind).toBe('claim');
    expect(playerPayout(summarizeChallenge(def, state, null), null)?.kind).toBe('join');
  });
});
