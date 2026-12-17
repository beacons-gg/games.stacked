import type { ChallengeDefinition } from '../types';
import { WORLD_CONFIG } from '../config';
import { PAST_CHALLENGES } from './past';

/**
 * The first shared challenge. Placed on a host with `npm run world:place`.
 * The room's `unique` is fixed here so every client resolves the same room.
 */
export const GREAT_SHUFFLE: ChallengeDefinition = {
  id: 'great-shuffle-2',
  title: 'The Great Shuffle',
  tagline: 'Everyone plays the same deck. Together, reach 250,000.',
  description:
    'Every run uses the same seeded deck, starting with Wildfire and two Foil sevens. ' +
    'Finish a run and add your final score to the community total; you can start 3 runs a day. ' +
    'When the community reaches 250,000, the first 200 contributors to claim get a Foil 7♥; ' +
    'at 1,000,000, a Holo 7♠ unlocks too, also for the first 200.',
  home: { name: 'Vondelpark, Amsterdam', lat: 52.358, lng: 4.8686 },
  requiresPresence: false,
  room: { host: WORLD_CONFIG.challengeHost, unique: '01M99ET88GY0YS2N5KNP4174P4' },
  endsAt: '2027-01-05T00:00:00Z',
  game: {
    seed: 'GREAT-SHUFFLE-2',
    startingUpgrades: ['wildfire'],
    variants: { '7h': 'foil', '7d': 'foil' },
    allowPersonalVariants: false,
  },
  // A run scores about 7,000: the goal is some 35 runs, the stretch goal some 140.
  // Runs a day came in mid-month (the room never knew about them).
  contribution: { metric: 'run_total_score', maxRunsPerPlayer: null, runsPerDay: 3 },
  rewards: [
    { pool: 'tier1', goal: 250_000, card: { kind: 'card', rank: 7, suit: 'hearts', variant: 'foil' }, supply: 200 },
    { pool: 'tier2', goal: 1_000_000, card: { kind: 'card', rank: 7, suit: 'spades', variant: 'holo' }, supply: 200 },
  ],
};

/**
 * The second challenge: opens as the Great Shuffle closes.
 * A different seed, Collector to start, and Neon aces in the deck, so it plays
 * like a straights-and-runs puzzle rather than a flush race. Runs under 2,500
 * don't count (the room refuses them), and each player starts 3 runs a day.
 */
export const HIGH_ROLLERS: ChallengeDefinition = {
  id: 'high-rollers-3',
  title: 'High Rollers',
  tagline: 'Same deck for everyone. Two goals, two cards.',
  description:
    'A new seeded deck: you start with Collector, and both black aces are Neon. ' +
    'You can start 3 runs a day; each run of 2,500 or more adds to the community total. ' +
    'At 250,000 the first 200 contributors to claim get a Neon A♠; ' +
    'at 1,000,000, a Holo K♥ unlocks too, also for the first 200.',
  home: { name: 'Museumplein, Amsterdam', lat: 52.3579, lng: 4.8813 },
  requiresPresence: false,
  room: { host: WORLD_CONFIG.challengeHost, unique: '01MA09VRJ8A3Z0R82NW33R6SDD' },
  startsAt: '2027-01-05T00:00:00Z',
  endsAt: '2027-02-02T00:00:00Z',
  game: {
    seed: 'HIGH-ROLLERS-3',
    startingUpgrades: ['collector'],
    variants: { As: 'neon', Ac: 'neon' },
    allowPersonalVariants: false,
  },
  contribution: { metric: 'run_total_score', maxRunsPerPlayer: null, runsPerDay: 3, minScore: 2500 },
  rewards: [
    { pool: 'tier1', goal: 250_000, card: { kind: 'card', rank: 14, suit: 'spades', variant: 'neon' }, supply: 200 },
    { pool: 'tier2', goal: 1_000_000, card: { kind: 'card', rank: 13, suit: 'hearts', variant: 'holo' }, supply: 200 },
  ],
};

/** The challenges players see. */
export const CHALLENGES: ChallengeDefinition[] = [GREAT_SHUFFLE, HIGH_ROLLERS];

/** Every challenge a card can have come from: the ones players see, and the past ones. */
export const ALL_CHALLENGES: ChallengeDefinition[] = [...CHALLENGES, ...PAST_CHALLENGES];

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
  return ALL_CHALLENGES.find((c) => c.id === id);
}
