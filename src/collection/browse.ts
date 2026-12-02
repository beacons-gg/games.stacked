/**
 * How the Collection screen slices what the player owns, as pure functions:
 * which cards a view shows, and how far each card back's set of a variant
 * is (a full Art Deco Foil deck is 52 cards to find).
 */
import { BACKS, type Cosmetic } from '@/cosmetics/catalog';
import { RARITY_ORDER, type GameData, type PlayingCard } from '@/game';
import { cardsForVariant, cardsPerBack, spareCopies, variantSize, type CollectionEntry } from './deck';

/** Owned: by variant. Newest: latest finds first. Spares: copies to share. Sets: each started set's progress. All: every card, gaps included. */
export type CollectionView = 'owned' | 'newest' | 'spares' | 'sets' | 'all';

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

/** A set: one variant with one back (Art Deco Foil), 52 cards to find (12 for Royal). */
export interface SetProgress {
  variant: string;
  back: string;
  have: number;
  total: number;
}

/** Every set the player has started: closest to complete first. */
export function startedSets(data: GameData, entries: readonly CollectionEntry[]): SetProgress[] {
  const counts = new Map<string, SetProgress>();
  for (const e of entries) {
    const key = `${e.variant}:${e.back}`;
    const set = counts.get(key) ?? { variant: e.variant, back: e.back, have: 0, total: variantSize(data, e.variant) };
    set.have += 1;
    counts.set(key, set);
  }
  return [...counts.values()].sort((a, b) => b.have / b.total - a.have / a.total || b.have - a.have);
}

export interface BackSummary {
  back: Cosmetic;
  /** Cards found with this back, across every variant. */
  have: number;
  total: number;
}

/**
 * The back picker's list: backs the player has cards with first (in catalog
 * order), then the rest from common to rarest, so it stays easy to scan as
 * backs are added.
 */
export function backSummaries(data: GameData, entries: readonly CollectionEntry[], backs: readonly Cosmetic[] = BACKS): BackSummary[] {
  const total = cardsPerBack(data);
  const rank = (b: BackSummary) => (b.have ? 0 : 1 + RARITY_ORDER.indexOf(b.back.rarity));
  return backs.map((back) => ({ back, have: entries.filter((e) => e.back === back.id).length, total })).sort((a, b) => rank(a) - rank(b) || a.back.order - b.back.order);
}
