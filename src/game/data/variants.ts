import type { VariantDefinition } from '../types';

/**
 * Collectible card variants: an enhanced version of one standard card (Foil
 * 7♥, Neon 10♣), used on that exact card in Arcade runs. They come from the
 * World (challenge rewards, caches: signed items) and from packs. Special
 * cards change *how* you score; variants change *what* you play with.
 * Balance data like everything in src/game/data, tuned so a deck of variants is
 * an edge, not a requirement: `npm run sim -- --compare-variants 1` (2026-11-25:
 * a standard deck wins 29% for the bot; 5 random variants about 40%; five of the
 * strongest about 47–50%). Revisit with playtest data.
 *
 * Ids are stable: they are written into signed items and saved collections.
 */
export const VARIANTS: VariantDefinition[] = [
  // Common: small, so a common pull still does something.
  {
    id: 'brass',
    name: 'Brass',
    description: '+10 chips when this card scores.',
    rarity: 'common',
    effects: [{ type: 'card_chips', amount: 10 }],
  },
  {
    id: 'copper',
    name: 'Copper',
    description: '+1 multiplier when this card scores.',
    rarity: 'common',
    effects: [{ type: 'card_mult', amount: 1 }],
  },
  // Uncommon.
  {
    id: 'foil',
    name: 'Foil',
    description: '+2 multiplier when this card scores.',
    rarity: 'uncommon',
    effects: [{ type: 'card_mult', amount: 2 }],
  },
  {
    id: 'neon',
    name: 'Neon',
    description: '+16 chips when this card scores.',
    rarity: 'uncommon',
    effects: [{ type: 'card_chips', amount: 16 }],
  },
  // Rare.
  {
    id: 'holo',
    name: 'Holo',
    description: '+10 chips and +1 multiplier when this card scores.',
    rarity: 'rare',
    effects: [
      { type: 'card_chips', amount: 10 },
      { type: 'card_mult', amount: 1 },
    ],
  },
  {
    id: 'lucky',
    name: 'Lucky',
    description: '1 in 2 chance to score twice.',
    rarity: 'rare',
    effects: [{ type: 'retrigger_chance', chance: 1 / 2 }],
  },
  {
    id: 'glass',
    name: 'Glass',
    description: '+2 multiplier when this card scores. 1 in 2 chance it then shatters: gone for this run, and your next bonus card offer is a rarity better.',
    rarity: 'rare',
    effects: [
      { type: 'card_mult', amount: 2 },
      { type: 'shatter_chance', chance: 1 / 2, offerBoost: 1 },
    ],
  },
  // Epic.
  {
    id: 'royal',
    name: 'Royal',
    description: 'Face cards only. +12 chips and +1 multiplier when this card scores.',
    rarity: 'epic',
    ranks: [11, 12, 13],
    effects: [
      { type: 'card_chips', amount: 12 },
      { type: 'card_mult', amount: 1 },
    ],
  },
  {
    id: 'inferno',
    name: 'Inferno',
    description: '+2 multiplier for each other heart that scores with it.',
    rarity: 'epic',
    effects: [{ type: 'mult_per_other_scoring_suit', suit: 'hearts', amount: 2 }],
  },
  // Legendary.
  {
    id: 'gilded',
    name: 'Gilded',
    description: '×1.5 multiplier when this card scores.',
    rarity: 'legendary',
    effects: [{ type: 'card_xmult', factor: 1.5 }],
  },
];
