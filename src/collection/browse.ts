/**
 * How the Collection screen slices what the player owns, as pure functions:
 * which cards a view shows, and how far each card back's set of a variant
 * is (a full Art Deco Foil deck is 52 cards to find).
 */
import { BACKS } from '@/cosmetics/catalog';
import type { GameData, PlayingCard } from '@/game';
import { cardsForVariant, collectibleCount, spareCopies, type CollectionEntry } from './deck';

/** Owned: by variant. Newest: latest finds first. Spares: copies to share. All: every card, gaps included. */
export type CollectionView = 'owned' | 'newest' | 'spares' | 'all';

/** A place in a grid: a copy the player has, or a card still to find. */
export type GridCell = { kind: 'owned'; entry: CollectionEntry } | { kind: 'missing'; card: PlayingCard };

/** The entries that match a back (null: every back). */
const withBack = (entries: readonly CollectionEntry[], back: string | null) => (back ? entries.filter((e) => e.back === back) : [...entries]);

/** Newest and Spares are one flat grid: latest finds first, or the most spares first. */
export function flatView(entries: readonly CollectionEntry[], view: 'newest' | 'spares', back: string | null): CollectionEntry[] {
  const mine = withBack(entries, back);
  return view === 'newest'
    ? mine.sort((a, b) => b.lastAt - a.lastAt)
    : mine.filter((e) => spareCopies(e) > 0).sort((a, b) => spareCopies(b) - spareCopies(a) || b.lastAt - a.lastAt);
}

const backIndex = new Map(BACKS.map((b, i) => [b.id, i]));

/**
 * One variant's grid, in deck order (suit, then rank). `all` adds a gap for
 * each card not found yet: in the chosen back, or in any back.
 */
export function variantCells(data: GameData, entries: readonly CollectionEntry[], variantId: string, back: string | null, all: boolean): GridCell[] {
  const mine = withBack(entries, back).filter((e) => e.variant === variantId);
  return cardsForVariant(data, variantId).flatMap((card): GridCell[] => {
    const have = mine.filter((e) => e.card === card.id).sort((a, b) => backIndex.get(a.back)! - backIndex.get(b.back)!);
    if (have.length) return have.map((entry) => ({ kind: 'owned', entry }));
    return all ? [{ kind: 'missing', card }] : [];
  });
}

export interface BackProgress {
  back: string;
  /** Cards of this variant found with this back. */
  have: number;
  /** Cards there are: a full set. */
  total: number;
}

/** How far each back's set of one variant is. */
export function backProgress(data: GameData, entries: readonly CollectionEntry[], variantId: string): BackProgress[] {
  const total = cardsForVariant(data, variantId).length;
  return BACKS.map((b) => ({ back: b.id, have: entries.filter((e) => e.variant === variantId && e.back === b.id).length, total }));
}

/** Found and total, across every variant: for one back, or every back. */
export function setTotals(data: GameData, entries: readonly CollectionEntry[], back: string | null): { have: number; total: number } {
  const all = collectibleCount(data);
  return { have: withBack(entries, back).length, total: back ? all / BACKS.length : all };
}
