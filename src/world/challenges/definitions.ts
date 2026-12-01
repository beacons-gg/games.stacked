import type { ChallengeDefinition } from '../types';
import { WORLD_CONFIG } from '../config';

/**
 * The first shared challenge. Placed on a host with `npm run world:place`.
 * The room's `unique` is fixed here so every client resolves the same room.
 */
export const GREAT_SHUFFLE: ChallengeDefinition = {
  id: 'great-shuffle',
  title: 'The Great Shuffle',
  tagline: 'Everyone plays the same deck. Together, reach 25,000.',
  description:
    'Every run uses the same seeded deck, starting with Wildfire and two Foil sevens. ' +
    'Finish a run and add your final score to the community total. ' +
    'When the community reaches the goal, every contributor can claim a Foil 7♥.',
  home: { name: 'Vondelpark, Amsterdam', lat: 52.358, lng: 4.8686 },
  requiresPresence: false,
  room: { host: WORLD_CONFIG.challengeHost, unique: '01M88N4WDYMQR058KX9GPD3SVD' },
  endsAt: '2026-12-15T00:00:00Z',
  game: {
    seed: 'GREAT-SHUFFLE-1',
    startingUpgrades: ['wildfire'],
    variants: { '7h': 'foil', '7d': 'foil' },
    allowPersonalVariants: false,
  },
  // Beta: sized for a small tester group (about 10 active testers over 3 weeks).
  contribution: { metric: 'run_total_score', maxRunsPerPlayer: null },
  // Placed before tiers existed: its one pool is called "rewards".
  rewards: [{ pool: 'rewards', goal: 25_000, card: { kind: 'card', rank: 7, suit: 'hearts', variant: 'foil' }, supply: 200 }],
};

/**
 * The second challenge: opens as the Great Shuffle closes, with a stretch goal.
 * A different seed, Collector to start, and Neon aces in the deck, so it plays
 * like a straights-and-runs puzzle rather than a flush race.
 */
export const HIGH_ROLLERS: ChallengeDefinition = {
  id: 'high-rollers',
  title: 'High Rollers',
  tagline: 'Same deck for everyone. Two goals, two cards.',
  description:
    'A new seeded deck: you start with Collector, and both black aces are Neon. ' +
    'Finish runs to add to the community total. At 30,000 every contributor can claim a Neon A♠; ' +
    'if the community pushes on to 60,000, a Holo K♥ unlocks too.',
  home: { name: 'Museumplein, Amsterdam', lat: 52.3579, lng: 4.8813 },
  requiresPresence: false,
  room: { host: WORLD_CONFIG.challengeHost, unique: '01M8A1QZP602GMFPF53C1NQ5QS' },
  startsAt: '2026-12-15T00:00:00Z',
  endsAt: '2027-01-12T00:00:00Z',
  game: {
    seed: 'HIGH-ROLLERS-1',
    startingUpgrades: ['collector'],
    variants: { As: 'neon', Ac: 'neon' },
    allowPersonalVariants: false,
  },
  contribution: { metric: 'run_total_score', maxRunsPerPlayer: null },
  rewards: [
    { pool: 'tier1', goal: 30_000, card: { kind: 'card', rank: 14, suit: 'spades', variant: 'neon' }, supply: 200 },
    { pool: 'tier2', goal: 60_000, card: { kind: 'card', rank: 13, suit: 'hearts', variant: 'holo' }, supply: 200 },
  ],
};

export const CHALLENGES: ChallengeDefinition[] = [GREAT_SHUFFLE, HIGH_ROLLERS];

/**
 * The challenge to put in front of players: the open one (latest start first),
 * else the next to open, else the most recently ended.
 */
export function featuredChallenge(now = Date.now(), list = CHALLENGES): ChallengeDefinition {
  const starts = (c: ChallengeDefinition) => (c.startsAt ? Date.parse(c.startsAt) : 0);
  const ends = (c: ChallengeDefinition) => Date.parse(c.endsAt);
  const open = list.filter((c) => starts(c) <= now && now < ends(c)).sort((a, b) => starts(b) - starts(a));
  const upcoming = list.filter((c) => starts(c) > now).sort((a, b) => starts(a) - starts(b));
  const ended = [...list].sort((a, b) => ends(b) - ends(a));
  return open[0] ?? upcoming[0] ?? ended[0];
}

export function getChallenge(id: string): ChallengeDefinition | undefined {
  return CHALLENGES.find((c) => c.id === id);
}
