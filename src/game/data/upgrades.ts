import type { UpgradeDefinition } from '../types';

/**
 * The special cards. Each one is pure data interpreted by the scoring engine;
 * add a card here and it appears in offers. Descriptions are player-facing and
 * must match the effects.
 */
export const UPGRADES: UpgradeDefinition[] = [
  // ── Common ────────────────────────────────────────────────
  {
    id: 'lucky_seven',
    name: 'Lucky Seven',
    description: 'Each scored 7 gives +7 Mult.',
    rarity: 'common',
    icon: '7',
    tags: ['rank'],
    effects: [{ type: 'card_mult', filter: { ranks: [7] }, amount: 7 }],
  },
  {
    id: 'wildfire',
    name: 'Wildfire',
    description: 'Each scored ♥ gives +3 Mult.',
    rarity: 'common',
    icon: '♥',
    tags: ['suit', 'flush'],
    effects: [{ type: 'card_mult', filter: { suits: ['hearts'] }, amount: 3 }],
  },
  {
    id: 'greed',
    name: 'Greed',
    description: 'Face cards (J, Q, K) score triple chips.',
    rarity: 'common',
    icon: '$',
    tags: ['face'],
    effects: [{ type: 'card_chip_factor', filter: { face: true }, factor: 3 }],
  },
  {
    id: 'recycler',
    name: 'Recycler',
    description: '+6 Chips for every card discarded this round.',
    rarity: 'common',
    icon: '↻',
    tags: ['discard'],
    effects: [{ type: 'chips_per_discarded_card', amount: 6 }],
  },
  {
    id: 'glitch',
    name: 'Glitch',
    description: 'One random scored card is worth 10–60 chips instead.',
    rarity: 'common',
    icon: '#',
    tags: ['random'],
    effects: [{ type: 'reroll_card_chips', min: 10, max: 60 }],
  },
  {
    id: 'chaos',
    name: 'Chaos',
    description: 'Each hand rolls one: +40 Chips, +5 Mult, or ×1.5 Mult.',
    rarity: 'common',
    icon: '✶',
    tags: ['random'],
    effects: [
      {
        type: 'random_bonus',
        options: [
          { weight: 1, label: '+40 Chips', bonus: { type: 'hand_chips', amount: 40 } },
          { weight: 1, label: '+5 Mult', bonus: { type: 'hand_mult', amount: 5 } },
          { weight: 1, label: '×1.5 Mult', bonus: { type: 'hand_xmult', factor: 1.5 } },
        ],
      },
    ],
  },
  // ── Uncommon ──────────────────────────────────────────────
  {
    id: 'royalty',
    name: 'Royalty',
    description: 'Each scored King or Queen gives +4 Mult.',
    rarity: 'uncommon',
    icon: '♛',
    tags: ['face', 'rank'],
    effects: [{ type: 'card_mult', filter: { ranks: [12, 13] }, amount: 4 }],
  },
  {
    id: 'collector',
    name: 'Collector',
    description: '+15 Chips per card in a run of 3+ consecutive ranks you play.',
    rarity: 'uncommon',
    icon: '⋯',
    tags: ['straight'],
    effects: [{ type: 'chips_per_run_card', amount: 15, minRunLength: 3 }],
  },
  {
    id: 'echo',
    name: 'Echo',
    description: 'The last scored card scores two extra times.',
    rarity: 'uncommon',
    icon: '»',
    tags: ['retrigger', 'rank', 'face', 'suit'],
    effects: [{ type: 'retrigger', target: 'last', times: 2 }],
  },
  {
    id: 'minimalist',
    name: 'Minimalist',
    description: '+2 Mult for each card short of five you play.',
    rarity: 'uncommon',
    icon: '▫',
    tags: ['small'],
    effects: [{ type: 'mult_per_unplayed_slot', amount: 2 }],
  },
  {
    id: 'momentum',
    name: 'Momentum',
    description: '+1 Mult for every round cleared this run.',
    rarity: 'uncommon',
    icon: '↗',
    tags: ['scaling'],
    effects: [{ type: 'mult_per_round_cleared', amount: 1 }],
  },
  // ── Rare ──────────────────────────────────────────────────
  {
    id: 'double_down',
    name: 'Double Down',
    description: 'After you discard, your next hand scores ×2 Mult.',
    rarity: 'rare',
    icon: '2×',
    tags: ['discard'],
    effects: [{ type: 'xmult_after_discard', factor: 2 }],
  },
  {
    id: 'wild_card',
    name: 'Wild Card',
    description: 'Four cards of a suit make a Flush. Flushes get +4 Mult.',
    rarity: 'rare',
    icon: '✱',
    tags: ['flush', 'suit'],
    effects: [
      { type: 'flush_wildcards', count: 1 },
      { type: 'hand_mult', amount: 4, filter: { handTypes: ['flush', 'straight_flush'] } },
    ],
  },
  // ── Legendary ─────────────────────────────────────────────
  {
    id: 'overclock',
    name: 'Overclock',
    description: '×3 Mult, but every hand costs an extra play.',
    rarity: 'legendary',
    icon: '×3',
    tags: ['scaling'],
    effects: [
      { type: 'hand_xmult', factor: 3 },
      { type: 'extra_play_cost', amount: 1 },
    ],
  },
  {
    id: 'mirror',
    name: 'Mirror',
    description: 'Copies the special card to its left.',
    rarity: 'legendary',
    icon: '◐',
    tags: ['copy'],
    effects: [{ type: 'copy_left' }],
  },
];
