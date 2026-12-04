/**
 * Core STACKED game types. Pure TypeScript: nothing in src/game may import
 * React, React Native, Expo or Beacon.
 */

export type Suit = 'hearts' | 'diamonds' | 'clubs' | 'spades';

/** 2–10, 11 = Jack, 12 = Queen, 13 = King, 14 = Ace. */
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface PlayingCard {
  id: string;
  suit: Suit;
  rank: Rank;
  /** Collectible variant on this specific card (e.g. Foil 7♥). */
  variant?: string;
}

export type HandTypeId =
  | 'high_card'
  | 'pair'
  | 'two_pair'
  | 'three_of_a_kind'
  | 'straight'
  | 'flush'
  | 'full_house'
  | 'four_of_a_kind'
  | 'straight_flush';

export interface HandDefinition {
  id: HandTypeId;
  name: string;
  chips: number;
  mult: number;
}

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

/** Rarities from most common to rarest. */
export const RARITY_ORDER: readonly Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

/** Matches individual scored cards. Every given field must match. */
export interface CardFilter {
  suits?: Suit[];
  ranks?: Rank[];
  /** Jack, Queen and King. */
  face?: boolean;
}

/** Matches the played hand. Every given field must match. */
export interface HandFilter {
  handTypes?: HandTypeId[];
  maxCardsPlayed?: number;
  minCardsPlayed?: number;
}

/** A hand-level bonus; also what a random roll can resolve to. */
export type HandBonus =
  | { type: 'hand_chips'; amount: number; filter?: HandFilter }
  | { type: 'hand_mult'; amount: number; filter?: HandFilter }
  | { type: 'hand_xmult'; factor: number; filter?: HandFilter };

/**
 * Declarative upgrade effects. The scoring engine interprets these in a fixed
 * pipeline order (see scoring.ts), so new upgrades are data, not code, as long
 * as they can be expressed with the existing effect types.
 */
export type UpgradeEffect =
  // Per scored card
  | { type: 'card_chips'; filter: CardFilter; amount: number }
  | { type: 'card_mult'; filter: CardFilter; amount: number }
  | { type: 'card_chip_factor'; filter: CardFilter; factor: number }
  | { type: 'retrigger'; target: 'first' | 'last'; times: number }
  | { type: 'reroll_card_chips'; min: number; max: number }
  // Hand level, additive
  | HandBonus
  | { type: 'chips_per_discarded_card'; amount: number }
  | { type: 'mult_per_round_cleared'; amount: number }
  | { type: 'mult_per_unplayed_slot'; amount: number }
  | { type: 'chips_per_run_card'; amount: number; minRunLength: number }
  | { type: 'random_bonus'; options: { weight: number; bonus: HandBonus; label: string }[] }
  // Hand level, multiplicative
  | { type: 'xmult_after_discard'; factor: number }
  // Rule modifiers
  | { type: 'flush_wildcards'; count: number }
  | { type: 'extra_play_cost'; amount: number }
  | { type: 'copy_left' };

export interface UpgradeDefinition {
  id: string;
  name: string;
  description: string;
  rarity: Rarity;
  /** Short glyph shown on the card face. Placeholder art. */
  icon: string;
  /** Used to favour offers that fit the current build. */
  tags: string[];
  effects: UpgradeEffect[];
}

export interface GameRules {
  handSize: number;
  maxCardsPerPlay: number;
  maxCardsPerDiscard: number;
  playsPerRound: number;
  discardsPerRound: number;
  /** One target per round; the run length is targets.length. */
  roundTargets: number[];
  upgradeOfferSize: number;
  maxUpgrades: number;
  /** How many collected variants a personal (Arcade) deck may carry. */
  variantSlots: number;
  rarityWeights: Record<Rarity, number>;
  /** Offer weight multiplier for upgrades sharing a tag with the current build. */
  synergyWeight: number;
  /** Chips a card adds when scored, by rank. */
  cardChips: Record<Rank, number>;
}

/**
 * What a card variant does when its card scores (pipeline step 2, once per
 * trigger), except `card_xmult`, which waits for the multiplier step (4).
 * Chances are rolled from the run's seeded effect stream, so runs replay exactly.
 */
export type VariantEffect =
  | { type: 'card_chips'; amount: number }
  | { type: 'card_mult'; amount: number }
  | { type: 'card_xmult'; factor: number }
  /** +amount Mult for each OTHER scoring card of this suit in the same hand. */
  | { type: 'mult_per_other_scoring_suit'; suit: Suit; amount: number }
  /** Chance (0–1) that the card scores one extra time this hand. */
  | { type: 'retrigger_chance'; chance: number }
  /**
   * Chance (0–1) that the card shatters after scoring: gone for the rest of the
   * run (never from the collection), and the run's next bonus card offer is
   * `offerBoost` rarities better.
   */
  | { type: 'shatter_chance'; chance: number; offerBoost: number };

/**
 * A collectible modifier on one standard card. Variants come from the World
 * (signed items) and change *what* you play with; special cards change *how*.
 */
export interface VariantDefinition {
  id: string;
  name: string;
  description: string;
  rarity: Rarity;
  effects: VariantEffect[];
  /** Only these ranks can carry it (Royal: face cards). Omit for any rank. */
  ranks?: Rank[];
}

/** cardId (e.g. "7h") → variant id. The deck stays 52 cards; a variant replaces the standard card. */
export type DeckVariants = Record<string, string>;

/** Everything that is tunable. Swap this object to rebalance the game. */
export interface GameData {
  rules: GameRules;
  hands: Record<HandTypeId, HandDefinition>;
  upgrades: UpgradeDefinition[];
  variants: VariantDefinition[];
}

export type RunPhase = 'playing' | 'choosing_upgrade' | 'won' | 'lost';

export interface BestHand {
  score: number;
  handType: HandTypeId;
  cards: PlayingCard[];
}

export interface RunStats {
  handsPlayed: number;
  cardsDiscarded: number;
  bestHand: BestHand | null;
  handTypeCounts: Partial<Record<HandTypeId, number>>;
  startedAt: number;
  endedAt: number | null;
}

/**
 * Fixed starting conditions shared by everyone playing the same challenge
 * (or daily run). The engine only knows the id; where the challenge lives
 * (e.g. a Beacon room on some host) is the app's concern, not the engine's.
 */
export interface RunChallenge {
  id: string;
  /** Special cards every participant starts with. */
  startingUpgrades?: string[];
  /** The challenge's own card variants. Part of its fixed, reproducible deck. */
  variants?: DeckVariants;
  /** Whether players' personal variants may join the challenge deck. Default: no. */
  allowPersonalVariants?: boolean;
  /** Play only the first N rounds (a short run, such as winning a card from a stack). Default: all. */
  rounds?: number;
  /** Plays per round, when not the game's usual number (a Street Deal day has its own). */
  plays?: number;
  /**
   * Score attack (a raid run): no round target. Every hand is played, and the
   * run finishes (phase `won`) when the hands run out; the round's score is
   * the result.
   */
  scoreAttack?: boolean;
}

export interface RunState {
  /** Bump when the shape changes so old saves can be discarded safely. */
  version: 1;
  id: string;
  /**
   * Deck order and upgrade offers for every round derive from the seed alone,
   * so two players with the same seed see the same cards whatever they play.
   */
  seed: string;
  /** Stream for in-hand random effects (Glitch, Chaos). */
  rngState: number;
  /** Card id → back id for the player's own cards. Cosmetic: the engine never reads it. Absent: Classic. */
  cardBacks?: Record<string, string>;
  challenge: RunChallenge | null;

  round: number;
  roundScore: number;
  targetScore: number;
  /** Sum of every hand scored this run. */
  totalScore: number;

  playsRemaining: number;
  discardsRemaining: number;

  drawPile: PlayingCard[];
  hand: PlayingCard[];

  upgrades: string[];
  offer: string[] | null;
  /** Variants in this run's deck; every round's fresh deck applies them. */
  deckVariants: DeckVariants;
  /** Cards shattered this run (Glass); every later round's deck leaves them out. Absent in older saves. */
  shattered?: string[];
  /** Rarities to raise this round's bonus card offer by (a Glass card shattered): 0 or absent for none. Reset when the next round starts. */
  offerBoost?: number;

  /** Cards discarded this round (Recycler). */
  discardedThisRound: number;
  /** A discard happened since the last hand (Double Down). */
  discardedSinceLastHand: boolean;
  roundsCleared: number;

  phase: RunPhase;
  stats: RunStats;
}

export interface ScoreStep {
  /** 'base', 'card', or the id of the upgrade that caused it. */
  source: string;
  label: string;
  cardId?: string;
  chips?: number;
  mult?: number;
  xmult?: number;
  /** Something to call out on the card: a Lucky extra score, a Glass card shattering. */
  event?: 'lucky' | 'shatter';
  /** Running totals after this step, for animation. */
  chipsAfter: number;
  multAfter: number;
}

export interface HandEvaluation {
  handType: HandTypeId;
  /** Played cards that count towards the combination, in play order. */
  scoringCards: PlayingCard[];
}

/** A chance effect a score breakdown leaves out: whether it fires is only known when the hand is played. */
export interface ScoreChance {
  /** 'variant:<id>' or the special card's id. */
  source: string;
  name: string;
  description: string;
  cardId?: string;
}

export interface ScoreResult extends HandEvaluation {
  handName: string;
  played: PlayingCard[];
  chips: number;
  mult: number;
  score: number;
  steps: ScoreStep[];
  rngState: number;
  /** Cards that shattered this hand (Glass): out of the deck for the rest of the run. */
  shattered: string[];
  /** Rarities the shattered cards raise the next bonus card offer by. */
  offerBoost: number;
}
