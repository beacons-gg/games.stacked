import type { HandDefinition, HandTypeId } from '../types';

/**
 * Base chips and multiplier per combination. Balance data: tune freely.
 * Order here is display order, weakest first.
 */
export const HANDS: Record<HandTypeId, HandDefinition> = {
  high_card: { id: 'high_card', name: 'High Card', chips: 5, mult: 1 },
  pair: { id: 'pair', name: 'Pair', chips: 10, mult: 2 },
  two_pair: { id: 'two_pair', name: 'Two Pair', chips: 20, mult: 2 },
  three_of_a_kind: { id: 'three_of_a_kind', name: 'Three of a Kind', chips: 30, mult: 3 },
  straight: { id: 'straight', name: 'Straight', chips: 30, mult: 4 },
  flush: { id: 'flush', name: 'Flush', chips: 35, mult: 4 },
  full_house: { id: 'full_house', name: 'Full House', chips: 40, mult: 4 },
  four_of_a_kind: { id: 'four_of_a_kind', name: 'Four of a Kind', chips: 60, mult: 7 },
  straight_flush: { id: 'straight_flush', name: 'Straight Flush', chips: 100, mult: 8 },
};
