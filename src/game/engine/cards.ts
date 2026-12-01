import type { DeckVariants, PlayingCard, Rank, Suit } from '../types';

export const SUITS: readonly Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];
export const RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

const RANK_LABELS: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  clubs: '♣',
  diamonds: '♦',
};

export function rankLabel(rank: Rank): string {
  return RANK_LABELS[rank] ?? String(rank);
}

export function suitSymbol(suit: Suit): string {
  return SUIT_SYMBOLS[suit];
}

export function cardLabel(card: Pick<PlayingCard, 'rank' | 'suit'>): string {
  return `${rankLabel(card.rank)}${suitSymbol(card.suit)}`;
}

export function isFaceCard(card: PlayingCard): boolean {
  return card.rank >= 11 && card.rank <= 13;
}

export function cardId(rank: Rank, suit: Suit): string {
  return `${rankLabel(rank)}${suit[0]}`;
}

/** "7h" → the 7 of hearts (with an optional variant); null if it isn't a card id. */
export function cardFromId(id: string, variant?: string): PlayingCard | null {
  const suit = SUITS.find((s) => s[0] === id.slice(-1));
  const rank = RANKS.find((r) => rankLabel(r) === id.slice(0, -1));
  if (!suit || !rank) return null;
  return variant ? { id, suit, rank, variant } : { id, suit, rank };
}

/** A fresh, ordered 52-card deck. Card ids are stable, e.g. "Qh", "10s". */
export function createDeck(variants: DeckVariants = {}): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      const id = cardId(rank, suit);
      deck.push(variants[id] ? { id, suit, rank, variant: variants[id] } : { id, suit, rank });
    }
  }
  return deck;
}

export function sortCards(cards: readonly PlayingCard[], by: 'rank' | 'suit'): PlayingCard[] {
  const suitOrder = (s: Suit) => SUITS.indexOf(s);
  return cards.slice().sort((a, b) =>
    by === 'rank'
      ? b.rank - a.rank || suitOrder(a.suit) - suitOrder(b.suit)
      : suitOrder(a.suit) - suitOrder(b.suit) || b.rank - a.rank,
  );
}
