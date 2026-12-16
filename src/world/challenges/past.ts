import type { ChallengeDefinition } from '../types';
import { WORLD_CONFIG } from '../config';

/**
 * Challenges no screen lists any more. Their rooms stay on the server, and the
 * definitions stay here, so "Restore my World cards" still finds the cards
 * players claimed there, and a link to one still opens. Never edit one: it
 * describes a room that is already placed.
 */

/** The beta's two. The 1.0 store build has them built in, so a new player sees them until the first update. */
const BETA_GREAT_SHUFFLE: ChallengeDefinition = {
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
  contribution: { metric: 'run_total_score', maxRunsPerPlayer: null },
  // Placed before tiers existed: its one pool is called "rewards".
  rewards: [{ pool: 'rewards', goal: 25_000, card: { kind: 'card', rank: 7, suit: 'hearts', variant: 'foil' }, supply: 200 }],
};

const BETA_HIGH_ROLLERS: ChallengeDefinition = {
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

/**
 * Placed for the store launch, then replaced before it opened (2026-12-16) by
 * high-rollers-3, which adds a minimum score. Nobody played it.
 */
const HIGH_ROLLERS_2: ChallengeDefinition = {
  id: 'high-rollers-2',
  title: 'High Rollers',
  tagline: 'Same deck for everyone. Two goals, two cards.',
  description:
    'A new seeded deck: you start with Collector, and both black aces are Neon. ' +
    'Finish runs to add to the community total. At 250,000 the first 200 contributors to claim get a Neon A♠; ' +
    'at 1,000,000, a Holo K♥ unlocks too, also for the first 200.',
  home: { name: 'Museumplein, Amsterdam', lat: 52.3579, lng: 4.8813 },
  requiresPresence: false,
  room: { host: WORLD_CONFIG.challengeHost, unique: '01M99ET88HS2HC7T4G6TXMNHQJ' },
  startsAt: '2027-01-05T00:00:00Z',
  endsAt: '2027-02-02T00:00:00Z',
  game: {
    seed: 'HIGH-ROLLERS-2',
    startingUpgrades: ['collector'],
    variants: { As: 'neon', Ac: 'neon' },
    allowPersonalVariants: false,
  },
  contribution: { metric: 'run_total_score', maxRunsPerPlayer: null },
  rewards: [
    { pool: 'tier1', goal: 250_000, card: { kind: 'card', rank: 14, suit: 'spades', variant: 'neon' }, supply: 200 },
    { pool: 'tier2', goal: 1_000_000, card: { kind: 'card', rank: 13, suit: 'hearts', variant: 'holo' }, supply: 200 },
  ],
};

export const PAST_CHALLENGES: ChallengeDefinition[] = [BETA_GREAT_SHUFFLE, BETA_HIGH_ROLLERS, HIGH_ROLLERS_2];
