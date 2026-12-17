import type { Policy } from '@beaconsgg/protocol-types';
import type { ChallengeDefinition } from '../types';

export const CONTRIBUTION_CLASS = 'run-score';

/**
 * The room policy for a challenge: the server-enforced part of its
 * contribution and reward rules.
 *
 * - Anyone may contribute a `run-score` item while the challenge is open.
 * - With `startsAt`, it is 'upcoming' until then (contributions get `phase`).
 * - After `endsAt` the room moves to `ended` and contributions get `phase`.
 * - With `minScore`, a run scoring less is refused.
 * - Each reward tier is a pool with its own grant rule: once the summed scores
 *   reach the tier's goal, each contributor's `collect` grants one card from it.
 *   Each player draws once per pool; an empty pool grants [].
 *
 * Not expressible today (so honest clients must respect it): a per-player cap
 * on contributions (beacons-gg/beacon.server#4; the app keeps `runsPerDay`), and rejecting a re-sent item
 * (beacons-gg/beacon.server#3). Scores are player-reported, never verified.
 */
export function challengePolicy(def: ChallengeDefinition): Policy {
  const sec = (iso: string) => Math.floor(Date.parse(iso) / 1000);
  const total = { sum: [{ var: 'contents' }, 'score'] };
  return {
    type: 'challenge',
    ops: {
      contribute: { role: 'public', phase: 'open' },
      collect: { role: 'contributor' },
      list: { role: 'public' },
    },
    lifecycle: def.startsAt
      ? { phases: ['upcoming', 'open', 'ended'], transitions: { open: 'startsAt', ended: 'endsAt' } }
      : { phases: ['open', 'ended'], transitions: { ended: 'endsAt' } },
    derived: { ...(def.startsAt ? { startsAt: sec(def.startsAt) } : {}), endsAt: sec(def.endsAt) },
    accept: {
      class: [CONTRIBUTION_CLASS],
      ...(def.contribution.minScore ? { minLevels: { score: def.contribution.minScore } } : {}),
    },
    // One rule per tier; each contributor draws once from each tier reached.
    grant: def.rewards.map((tier) => ({
      op: 'collect',
      from: tier.pool,
      count: 1,
      when: { '>=': [total, tier.goal] },
    })),
  } as Policy;
}
