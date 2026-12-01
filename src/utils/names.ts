import { cardLabel, DEFAULT_GAME_DATA as data, getVariant, type Rank, type Suit } from '@/game';
import { textGlyphs } from '@/theme';

/** "Foil 7♥": a card variant's name with its card, for text on screen. */
export const variantCardName = (variant: string, card: { rank: Rank; suit: Suit }) => `${getVariant(data, variant).name} ${textGlyphs(cardLabel(card))}`;

/** "1 player", "3 players". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
