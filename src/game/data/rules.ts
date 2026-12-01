import type { GameRules } from '../types';

/**
 * Run rules. These are balance data, not design decisions: tune them with
 * `npm run sim` (scripts/simulate.ts) and playtesting.
 */
export const RULES: GameRules = {
  // Spec started at 5: the sim cleared round 1 in ~11% of runs and left almost
  // no choice in which cards to play. 7 gives real selection decisions.
  handSize: 7,
  maxCardsPerPlay: 5,
  maxCardsPerDiscard: 5,
  playsPerRound: 3,
  discardsPerRound: 2,
  // Spec started at 300, 750, 1500, 3000, 6000; the sim showed ~0% wins there.
  // These give a random-upgrade bot ~27% wins; deliberate players do better.
  roundTargets: [180, 420, 800, 1400, 2600],
  upgradeOfferSize: 3,
  maxUpgrades: 5,
  // Enough for a theme, not enough to make the deck the whole strategy (npm run sim -- --compare-variants 1).
  variantSlots: 5,
  rarityWeights: { common: 60, uncommon: 30, rare: 12, epic: 6, legendary: 4 },
  synergyWeight: 1.6,
  cardChips: { 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, 11: 10, 12: 10, 13: 10, 14: 11 },
};
