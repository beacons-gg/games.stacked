import type { PlayingCard, Rank, Suit } from '../../types';

const SUIT: Record<string, Suit> = { s: 'spades', h: 'hearts', c: 'clubs', d: 'diamonds' };
const RANK: Record<string, Rank> = { J: 11, Q: 12, K: 13, A: 14 };

/** c('Qh') → Queen of hearts, c('10s') → ten of spades. */
export function c(code: string): PlayingCard {
  const suit = SUIT[code.slice(-1)];
  const r = code.slice(0, -1);
  const rank = (RANK[r] ?? Number(r)) as Rank;
  return { id: code, suit, rank };
}

export const cards = (codes: string) => codes.split(' ').map(c);
