import type { ObjectiveDefinition } from './objectives';

/**
 * Objectives and achievements, as data. Daily objectives: three a day, picked
 * from this pool. Achievements: permanent. Rewards open a pack from
 * src/collection/packs.ts. First tuning values: adjust freely.
 */
export const DAILY_OBJECTIVES: ObjectiveDefinition[] = [
  { id: 'pair-up', name: 'Pair Up', description: 'Score 500 points with a Pair.', category: 'daily', requirement: { type: 'hand_score', min: 500, handTypes: ['pair'] }, rewardPack: 'reward' },
  { id: 'red-carpet', name: 'Red Carpet', description: 'Score a hand of five red cards (hearts and diamonds).', category: 'daily', requirement: { type: 'hand_cards', count: 5, suits: ['hearts', 'diamonds'] }, rewardPack: 'reward' },
  { id: 'lucky-seven', name: 'Lucky Seven', description: 'Score three 7s in one run, in any hands.', category: 'daily', requirement: { type: 'cards_scored_in_run', count: 3, ranks: [7] }, rewardPack: 'reward' },
  { id: 'high-roller', name: 'High Roller', description: 'Score 2,000 points in one hand.', category: 'daily', requirement: { type: 'hand_score', min: 2000 }, rewardPack: 'reward' },
  { id: 'full-house', name: 'Full House', description: 'Score a Full House.', category: 'daily', requirement: { type: 'hand_played', handType: 'full_house' }, rewardPack: 'reward' },
  { id: 'straight-shooter', name: 'Straight Shooter', description: 'Score a Straight (a Straight Flush counts too).', category: 'daily', requirement: { type: 'hand_played', handType: ['straight', 'straight_flush'] }, rewardPack: 'reward' },
  { id: 'face-off', name: 'Face Off', description: 'Score a hand with three face cards.', category: 'daily', requirement: { type: 'hand_cards', count: 3, ranks: [11, 12, 13] }, rewardPack: 'reward' },
  { id: 'three-runs', name: 'Regular', description: 'Finish 3 runs today, win or lose.', category: 'daily', requirement: { type: 'runs_finished', count: 3 }, rewardPack: 'reward' },
  {
    id: 'the-collector',
    name: 'The Collector',
    description: 'Score with 3 different card variants in one run.',
    category: 'daily',
    requirement: { type: 'variants_scored_in_run', distinct: 3 },
    rewardPack: 'reward',
    needs: { variants: 3 },
  },
  {
    id: 'pay-it-forward',
    name: 'Pay It Forward',
    description: 'Drop a card in a stack on the map for another player to win.',
    category: 'daily',
    requirement: { type: 'cards_dropped', count: 1 },
    rewardPack: 'reward',
    needs: { droppable: true },
  },
];

export const ACHIEVEMENTS: ObjectiveDefinition[] = [
  { id: 'first-run', name: 'First Run', description: 'Finish your first run.', category: 'achievement', requirement: { type: 'runs_finished', count: 1 }, rewardPack: 'reward' },
  { id: 'first-victory', name: 'First Victory', description: 'Win a run.', category: 'achievement', requirement: { type: 'runs_won', count: 1 }, rewardPack: 'reward' },
  { id: 'ten-runs', name: 'Regular Customer', description: 'Finish 10 runs.', category: 'achievement', requirement: { type: 'runs_finished', count: 10 }, rewardPack: 'reward-rare' },
  { id: 'big-hand', name: 'Ten Grand', description: 'Score 10,000 points in one hand.', category: 'achievement', requirement: { type: 'hand_score', min: 10_000 }, rewardPack: 'reward-rare' },
  { id: 'full-build', name: 'Full House of Cards', description: 'Hold five special cards in one build.', category: 'achievement', requirement: { type: 'upgrades_held', count: 5 }, rewardPack: 'reward' },
  { id: 'no-second-chances', name: 'No Second Chances', description: 'Win a run without discarding.', category: 'achievement', requirement: { type: 'run_won', noDiscards: true }, rewardPack: 'reward-rare' },
  { id: 'standard-bearer', name: 'Standard Bearer', description: 'Win a run with a standard deck (no variants).', category: 'achievement', requirement: { type: 'run_won', standardDeck: true }, rewardPack: 'reward-rare' },
  { id: 'first-legendary', name: 'Gilded Age', description: 'Own a legendary card variant.', category: 'achievement', requirement: { type: 'variant_owned', rarity: 'legendary' }, rewardPack: null },
  { id: 'community', name: 'Community Spirit', description: 'Add a run to a community challenge.', category: 'achievement', requirement: { type: 'challenge_contributed' }, rewardPack: 'reward' },
  { id: 'first-cache', name: 'Finders Keepers', description: 'Claim a card from a card cache in the World.', category: 'achievement', requirement: { type: 'caches_claimed', count: 1 }, rewardPack: 'reward' },
  { id: 'explorer', name: 'Grand Tour', description: 'Claim cards from 3 different card caches.', category: 'achievement', requirement: { type: 'caches_claimed', count: 3 }, rewardPack: 'reward-rare' },
];

/** How many daily objectives are offered each day. */
export const DAILY_COUNT = 3;
