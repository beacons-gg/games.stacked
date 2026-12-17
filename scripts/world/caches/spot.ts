import type { Rank, Suit } from '../../../src/game';
import type { CacheDefinition, CardItemBirth } from '../../../src/world';

/** A cache as the region lists write it: everything but the supply, which every cache shares. */
export type CacheSpot = Omit<CacheDefinition, 'supply'>;

export const card = (rank: Rank, suit: Suit, variant: 'neon' | 'holo' | 'foil'): CardItemBirth => ({ kind: 'card', rank, suit, variant });
