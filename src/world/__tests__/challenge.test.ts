import { createRun, DEFAULT_GAME_DATA as data } from '@/game';
import { describe, expect, it } from 'vitest';
import { challengeRunOptions } from '../challenges/game-config';
import { challengePolicy } from '../challenges/policy';
import { contributionItem, parseCardItem, summarizeChallenge, type RoomItem } from '../challenges/progress';
import { ALL_CHALLENGES, CHALLENGES, featuredChallenge, getChallenge, GREAT_SHUFFLE, HIGH_ROLLERS } from '../challenges/definitions';

/** The real definition, with one fixed goal so these tests don't depend on balance data. */
const def = { ...GREAT_SHUFFLE, rewards: [{ ...GREAT_SHUFFLE.rewards[0], pool: 'rewards', goal: 100_000 }] };

const item = (unique: string, owner: string, score: number): RoomItem => ({
  unique,
  owner,
  birth: { kind: 'run-score', score },
  match: { class: 'run-score', levels: { score } },
});
const reward = (unique: string, owner?: string): RoomItem => ({
  unique,
  owner: owner ?? null,
  birth: { ...def.rewards[0].card },
});

describe('challenge definitions', () => {
  it('are valid against the game data', () => {
    for (const c of ALL_CHALLENGES) {
      const { seed, options } = challengeRunOptions(c);
      const run = createRun(data, seed, 0, options);
      expect(run.challenge?.id).toBe(c.id);
      expect(run.upgrades).toEqual(c.game.startingUpgrades);
      for (const t of c.rewards) expect(parseCardItem({ ...t.card })).not.toBeNull();
      expect(c.rewards.map((t) => t.goal)).toEqual([...c.rewards.map((t) => t.goal)].sort((a, b) => a - b));
      expect(new Set(c.rewards.map((t) => t.pool)).size).toBe(c.rewards.length);
      expect(Number.isNaN(Date.parse(c.endsAt))).toBe(false);
    }
  });

  it('never share an id or a room, and keep the past ones off the lists', () => {
    expect(new Set(ALL_CHALLENGES.map((c) => c.id)).size).toBe(ALL_CHALLENGES.length);
    expect(new Set(ALL_CHALLENGES.map((c) => c.room.unique)).size).toBe(ALL_CHALLENGES.length);
    // The beta's: hidden, but a link still opens one and its cards can be restored.
    expect(CHALLENGES.map((c) => c.id)).not.toContain('great-shuffle');
    expect(getChallenge('great-shuffle')?.room.unique).toBe('01M88N4WDYMQR058KX9GPD3SVD');
  });

  it('say the goals and supplies they have', () => {
    for (const c of CHALLENGES) {
      const goals = c.rewards.map((t) => t.goal.toLocaleString('en-US'));
      // Each goal in the description is followed by its own supply, before the next goal.
      const parts = c.description.split(new RegExp(`(${[...goals].reverse().join('|')})`)).slice(1);
      expect(parts.filter((_, i) => i % 2 === 0)).toEqual(goals);
      c.rewards.forEach((t, i) => expect(parts[i * 2 + 1]).toMatch(new RegExp(`first ${t.supply}\\b`)));
      for (const n of c.tagline.match(/\d+(,\d{3})+/g) ?? []) expect(goals).toContain(n);
    }
  });

  it('give every player the same opening hand', () => {
    const { seed, options } = challengeRunOptions(def);
    const a = createRun(data, seed, 1, options);
    const b = createRun(data, seed, 999, options);
    expect(a.hand).toEqual(b.hand);
    expect(a.hand.concat(a.drawPile).filter((c) => c.variant).map((c) => c.id).sort()).toEqual(['7d', '7h']);
  });
});

describe('challenge policy', () => {
  it('encodes the goal, the end time and the reward grant', () => {
    const p = challengePolicy(def) as unknown as Record<string, any>;
    expect(p.ops.contribute).toEqual({ role: 'public', phase: 'open' });
    expect(p.ops.collect.role).toBe('contributor');
    expect(p.derived.endsAt).toBe(Date.parse(def.endsAt) / 1000);
    expect(p.grant).toHaveLength(1);
    expect(p.grant[0].from).toBe('rewards');
    expect(JSON.stringify(p.grant[0].when)).toContain(String(def.rewards[0].goal));
    expect(p.lifecycle.phases).toEqual(['open', 'ended']);
  });

  it('stages several tiers and a scheduled start', () => {
    const p = challengePolicy(HIGH_ROLLERS) as unknown as Record<string, any>;
    expect(p.grant.map((g: { from: string }) => g.from)).toEqual(['tier1', 'tier2']);
    expect(p.lifecycle).toEqual({ phases: ['upcoming', 'open', 'ended'], transitions: { open: 'startsAt', ended: 'endsAt' } });
    expect(p.derived.startsAt).toBe(Date.parse(HIGH_ROLLERS.startsAt!) / 1000);
  });
});

describe('featuredChallenge', () => {
  it('shows the open one, else the next, else the latest ended', () => {
    expect(featuredChallenge(Date.parse('2026-12-01'))).toBe(GREAT_SHUFFLE);
    expect(featuredChallenge(Date.parse('2027-01-20'))).toBe(HIGH_ROLLERS);
    expect(featuredChallenge(Date.parse('2027-03-01'))).toBe(HIGH_ROLLERS);
    expect(featuredChallenge(Date.parse('2026-12-01'), [HIGH_ROLLERS])).toBe(HIGH_ROLLERS); // upcoming
  });
});

describe('summarizeChallenge', () => {
  it('sums scores, counts contributors and rewards', () => {
    const s = summarizeChallenge(
      def,
      {
        phase: 'open',
        contents: [item('a', 'alice', 40_000), item('b', 'bob', 30_000)],
        rewards: [reward('r1'), reward('r2')],
        contributors: { alice: ['a'], bob: ['b'] },
      },
      'alice',
    );
    expect(s).toMatchObject({ total: 70_000, goalReached: false, contributors: 2, rewardsLeft: 2, open: true });
    expect(s.fraction).toBeCloseTo(0.7);
    expect(s.me).toMatchObject({ contributed: 40_000, runs: 1, canCollect: false });
  });

  it('ignores a re-sent duplicate item (beacon.server#3)', () => {
    const dup = item('a', 'alice', 60_000);
    const s = summarizeChallenge(def, { contents: [dup, dup] }, 'alice');
    expect(s.total).toBe(60_000);
    expect(s.me?.runs).toBe(1);
  });

  it('lets a contributor collect once the goal is reached, once', () => {
    const state = {
      contents: [item('a', 'alice', 60_000), item('b', 'bob', 50_000)],
      rewards: [reward('r1', 'bob'), reward('r2')],
      contributors: { alice: ['a'], bob: ['b'] },
      granted: { bob: { rewards: ['r1'] } },
    };
    expect(summarizeChallenge(def, state, 'alice').me?.canCollect).toBe(true);
    const bob = summarizeChallenge(def, state, 'bob').me!;
    expect(bob.canCollect).toBe(false);
    expect(bob.collected.map((r) => r.unique)).toEqual(['r1']);
    expect(summarizeChallenge(def, state, 'carol').me?.canCollect).toBe(false); // never contributed
  });

  it('reports no reward when the pool is empty', () => {
    const state = { contents: [item('a', 'alice', 200_000)], rewards: [reward('r1', 'bob')], contributors: { alice: ['a'] } };
    const s = summarizeChallenge(def, state, 'alice');
    expect(s.rewardsLeft).toBe(0);
    expect(s.me?.canCollect).toBe(false);
  });

  it('tracks each tier: the stretch goal unlocks a second card per contributor', () => {
    const tierCard = (unique: string, owner?: string): RoomItem => ({ unique, owner: owner ?? null, birth: { ...HIGH_ROLLERS.rewards[1].card } });
    const state = {
      contents: [item('a', 'alice', 600_000), item('b', 'bob', 450_000)],
      tier1: [reward('t1a', 'alice'), reward('t1b')],
      tier2: [tierCard('t2a'), tierCard('t2b')],
      contributors: { alice: ['a'], bob: ['b'] },
      granted: { alice: { tier1: ['t1a'] } },
    };
    const s = summarizeChallenge(HIGH_ROLLERS, state, 'alice');
    expect(s.goalReached).toBe(true);
    expect(s.allReached).toBe(true);
    expect(s.goal).toBe(1_000_000);
    expect(s.tiers.map((t) => [t.reached, t.left, !!t.mine, t.canCollect])).toEqual([
      [true, 1, true, false],
      [true, 2, false, true],
    ]);
    expect(s.me?.canCollect).toBe(true);
    const early = summarizeChallenge(HIGH_ROLLERS, { contents: [item('a', 'alice', 350_000)], tier1: [], tier2: [] });
    expect(early.goal).toBe(1_000_000); // first tier reached: the bar now aims at the stretch goal
    expect(summarizeChallenge(HIGH_ROLLERS, { phase: 'upcoming' }).upcoming).toBe(true);
  });

  it('handles a missing room', () => {
    expect(summarizeChallenge(def, null, 'x')).toMatchObject({ total: 0, contributors: 0, open: true });
  });
});

describe('items', () => {
  it('parses only valid card collectibles', () => {
    expect(parseCardItem({ kind: 'card', rank: 7, suit: 'hearts', variant: 'foil' })).toEqual({
      kind: 'card',
      rank: 7,
      suit: 'hearts',
      variant: 'foil',
      back: 'back-classic', // no back: Classic
    });
    expect(parseCardItem({ kind: 'card', rank: 7, suit: 'hearts', variant: 'foil', back: 'back-deco' })?.back).toBe('back-deco');
    expect(parseCardItem({ kind: 'card', rank: 7, suit: 'hearts', variant: 'foil', back: 'back-from-the-future' })?.back).toBe('back-classic');
    expect(parseCardItem({ kind: 'card', rank: 1, suit: 'hearts', variant: 'foil' })).toBeNull();
    expect(parseCardItem({ kind: 'card', rank: 7, suit: 'hearts', variant: 'gold' })).toBeNull();
    expect(parseCardItem({ kind: 'note' })).toBeNull();
  });

  it('builds a contribution from a finished run', () => {
    expect(contributionItem(def, { id: 'r1', totalScore: 1234.9 })).toEqual({
      birth: { kind: 'run-score', challenge: 'great-shuffle-2', run: 'r1', score: 1234 },
      match: { class: 'run-score', levels: { score: 1234 } },
    });
  });
});

describe('geo', async () => {
  const { distanceMeters, formatDistance, formatSpeed } = await import('../geo');
  it('measures distances', () => {
    const dam = { lat: 52.3731, lng: 4.8926 };
    const vondelpark = { lat: 52.358, lng: 4.8686 };
    expect(distanceMeters(dam, dam)).toBe(0);
    expect(distanceMeters(dam, vondelpark)).toBeGreaterThan(2200);
    expect(distanceMeters(dam, vondelpark)).toBeLessThan(2500);
    expect(formatDistance(42.4, 'mi')).toBe('140 ft');
    expect(formatDistance(2345, 'mi')).toBe('1.5 mi');
    expect(formatDistance(1609.344 * 3, 'mi')).toBe('3 mi');
    expect(formatDistance(1609.344 * 12.4, 'mi')).toBe('12 mi');
    expect(formatDistance(42.4, 'km')).toBe('40 m');
    expect(formatDistance(996, 'km')).toBe('1 km');
    expect(formatDistance(2345, 'km')).toBe('2.3 km');
    expect(formatDistance(1609.344 * 3, 'km')).toBe('4.8 km');
    expect(formatDistance(1609.344 * 25, 'km')).toBe('40 km');
    expect(formatSpeed(6.7, 'mi')).toBe('15 mph');
    expect(formatSpeed(6.7, 'km')).toBe('24 km/h');
  });
});
