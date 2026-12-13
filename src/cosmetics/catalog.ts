/**
 * Every cosmetic in STACKED, as data (doc/card-stacks.md). Cosmetics never
 * change scoring, so challenges stay fair. Each entry says where it can come
 * from; a store later adds `{ type: 'store', product }` sources and a service
 * that signs the item, with no change to how cosmetics are owned or shown.
 */
import type { Rarity } from '@/game';

export type CosmeticKind = 'frame' | 'back' | 'effect';

export type CosmeticSource =
  /** Everyone has it. */
  | { type: 'default' }
  /** Earned per card by collecting this many copies of it, ever. */
  | { type: 'milestone'; copies: number }
  /** Earned by doing something once. */
  | { type: 'first'; action: 'drop' }
  /** Earned when another player wins a card you dropped in a stack. */
  | { type: 'shared' }
  /** The reward for a raid that broke the House. */
  | { type: 'raid' }
  /** The card kept at the end of a Street Deal day. */
  | { type: 'street' }
  /** Found on the map: in a stack or a cache. */
  | { type: 'map' }
  /** In a pack (a cosmetic pack is a pack definition like the daily pack). */
  | { type: 'pack'; pack: string }
  /** Sold in a store (not yet): the platform's product id. */
  | { type: 'store'; product: string };

export interface Cosmetic {
  id: string;
  kind: CosmeticKind;
  name: string;
  description: string;
  rarity: Rarity;
  /**
   * Where it sits among its kind in pickers and lists, lowest first (backs:
   * the order a player meets them). Set it on every new cosmetic, so lists
   * don't depend on where an entry sits in this file.
   */
  order: number;
  sources: CosmeticSource[];
  /**
   * Art kept on a Beacon server's media storage (`<hash>@host`), for
   * cosmetics added after this build. Built-in ones are drawn in code by id.
   */
  media?: string;
}

export const COSMETICS: readonly Cosmetic[] = [
  {
    id: 'frame-silver',
    kind: 'frame',
    name: 'Silver frame',
    description: 'A silver border on a card you’ve collected 5 copies of.',
    rarity: 'rare',
    order: 1,
    sources: [{ type: 'milestone', copies: 5 }],
  },
  {
    id: 'frame-gold',
    kind: 'frame',
    name: 'Gold frame',
    description: 'A gold border on a card you’ve collected 10 copies of.',
    rarity: 'legendary',
    order: 2,
    sources: [{ type: 'milestone', copies: 10 }],
  },
  {
    id: 'back-classic',
    kind: 'back',
    name: 'Classic',
    description: 'Brass diamonds on deep green. Most cards come with it.',
    rarity: 'common',
    order: 1,
    sources: [{ type: 'default' }],
  },
  {
    id: 'back-deco',
    kind: 'back',
    name: 'Art Deco',
    description: 'A brass sunburst and stepped arch. About 1 in 6 daily-pack and objective cards, and the first card you leave in a stack earns an Art Deco copy of it.',
    rarity: 'epic',
    order: 2,
    sources: [
      { type: 'pack', pack: 'daily' },
      { type: 'pack', pack: 'reward' },
      { type: 'first', action: 'drop' },
    ],
  },
  {
    id: 'back-dealer',
    kind: 'back',
    name: 'Dealer',
    description: 'A fan of cards and a chip on garnet. Only for sharing: when another player wins a card you left in a stack, you get a Dealer copy of it.',
    rarity: 'legendary',
    order: 3,
    sources: [{ type: 'shared' }],
  },
  {
    id: 'back-sanjuan',
    kind: 'back',
    name: 'San Juan Islands',
    description: 'A brass sea chart of the San Juan Islands. Only on the card a raid’s party wins when it breaks the House.',
    rarity: 'legendary',
    order: 4,
    sources: [{ type: 'raid' }],
  },
  {
    id: 'back-street',
    kind: 'back',
    name: 'Street',
    description: 'A brass street map with cards lying on its blocks. Only on the card you keep from a Street Deal day.',
    rarity: 'legendary',
    order: 5,
    sources: [{ type: 'street' }],
  },
];

export const getCosmetic = (id: string) => COSMETICS.find((c) => c.id === id);
/** One kind of cosmetic, in its `order`. */
export function cosmeticsOfKind(kind: CosmeticKind): Cosmetic[] {
  return COSMETICS.filter((c) => c.kind === kind).sort((a, b) => a.order - b.order);
}

/**
 * Every card copy has a back (doc/card-stacks.md): part of what you collect,
 * so an Art Deco Foil 7♥ and a Classic Foil 7♥ are two different cards to
 * find. Cards from before backs existed, and unknown backs, are Classic.
 */
export const DEFAULT_BACK = 'back-classic';
/** Only from sharing: a copy of each card of yours another player wins. */
export const DEALER_BACK = 'back-dealer';
/** Only on raid rewards (doc/raids.md). */
export const RAID_BACK = 'back-sanjuan';
/** Only on Street Deal rewards (doc/street-deal.md). */
export const STREET_BACK = 'back-street';
export const BACKS = cosmeticsOfKind('back');
export const normalizeBack = (id: unknown): string => (typeof id === 'string' && BACKS.some((b) => b.id === id) ? id : DEFAULT_BACK);
export const backName = (id: string | undefined) => getCosmetic(normalizeBack(id))?.name ?? 'Classic';
export type FrameTier = 'silver' | 'gold';

/** The frame a card has earned from how many copies of it were ever collected. */
export function frameFor(copiesEver: number): FrameTier | null {
  return copiesEver >= 10 ? 'gold' : copiesEver >= 5 ? 'silver' : null;
}

/** The next frame and how many copies it needs, or null once gold. */
export function nextFrame(copiesEver: number): { tier: FrameTier; copies: number } | null {
  return copiesEver < 5 ? { tier: 'silver', copies: 5 } : copiesEver < 10 ? { tier: 'gold', copies: 10 } : null;
}

/** Cosmetics everyone owns. */
export const defaultCosmetics = () => COSMETICS.filter((c) => c.sources.some((s) => s.type === 'default')).map((c) => c.id);
