import type { ChallengeDefinition } from '../types';
import { WORLD_CONFIG } from '../config';

/**
 * Challenges no screen lists any more. Their rooms stay on the server, and the
 * definitions stay here, so "Restore my World cards" still finds the cards
 * players claimed there, and a link to one still opens. Never edit one: it
 * describes a room that is already placed.
 *
 * A room nobody claimed a card from can be removed from the server instead
 * (Beacon's admin.room.remove), and its definition with it: the beta's High
 * Rollers and high-rollers-2 went that way on 2026-12-17, unplayed.
 */

/** The beta's first. The 1.0 store build has it built in, so a new player sees it until the first update. */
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

export const PAST_CHALLENGES: ChallengeDefinition[] = [BETA_GREAT_SHUFFLE];
