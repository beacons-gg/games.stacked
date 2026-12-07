/**
 * The player's collection and personal deck, as pure functions (no storage,
 * no React): what they own, grouped for display, and which owned variants
 * their Arcade deck carries.
 *
 * Owned cards are individual copies (a signed World item, or later a local
 * pack card); the collection groups them into one entry per card and variant
 * with a copy count. A deck is a map of card positions to variants, at most
 * `rules.variantSlots` of them, one variant per position.
 */
import { cardFromId, cardId, getVariant, RANKS, SUITS, type DeckVariants, type GameData, type PlayingCard, type Rank, type Suit } from '@/game';
import type { OwnedCard } from '@/storage/collection';
import { BACKS, DEALER_BACK, DEFAULT_BACK, normalizeBack } from '@/cosmetics/catalog';

export interface CollectionEntry {
  /** "7h" */
  card: string;
  variant: string;
  /** The back these copies have: part of what's collected (Classic and Art Deco are two cards). */
  back: string;
  playing: PlayingCard;
  copies: number;
  /** Where the copies came from (challenge or cache names), oldest first. */
  sources: string[];
  firstAt: number;
  /** When the newest copy arrived. */
  lastAt: number;
  /** At least one copy is a signed World card (follows the identity); otherwise device-only. */
  world: boolean;
  /** Copies that can be dropped in a stack: device cards and cards won from stacks (oldest first). */
  droppable: OwnedCard[];
}

/** One card copy as the deck sees it: card, variant and back. */
export type DeckCopy = Pick<CollectionEntry, 'card' | 'variant' | 'back'>;

/** A World card: a reward that stays in its Beacon room, owned by the player's identity. */
export const isWorldCard = (o: Pick<OwnedCard, 'origin'>) => o.origin === undefined || o.origin === 'world';
/**
 * Thank-you cards for sharing (src/storage/shares.ts) stay with the player:
 * dropping them would earn another. Any Dealer-back card is one, wherever it
 * came from, so a Dealer card can never be dropped to earn a Dealer copy.
 */
export const isKeepsake = (o: Pick<OwnedCard, 'keepsake' | 'back'>) => !!o.keepsake || o.back === DEALER_BACK;

/** The collecting key: card, variant and back ("7h:foil:back-deco"). */
export const entryKey = (card: string, variant: string, back: string | undefined) => `${card}:${variant}:${normalizeBack(back)}`;

/** What a frame counts copies of: card and variant, whatever the back. */
export const copyKey = (c: { rank: Rank; suit: Suit; variant: string }) => `${c.rank}:${c.suit}:${c.variant}`;

/** One entry per (card, variant, back), oldest find first. Unknown variants (from a newer app) are skipped. */
export function groupCollection(data: GameData, owned: readonly OwnedCard[]): CollectionEntry[] {
  const known = new Set(data.variants.map((v) => v.id));
  const byKey = new Map<string, CollectionEntry>();
  for (const o of [...owned].sort((a, b) => a.acquiredAt - b.acquiredAt)) {
    if (!known.has(o.variant)) continue;
    const card = cardId(o.rank, o.suit);
    const back = normalizeBack(o.back);
    const key = entryKey(card, o.variant, back);
    const entry = byKey.get(key);
    const droppable = isWorldCard(o) || isKeepsake(o) ? [] : [o];
    if (entry) {
      entry.copies += 1;
      entry.lastAt = o.acquiredAt;
      if (!entry.sources.includes(o.source)) entry.sources.push(o.source);
      if (isWorldCard(o)) entry.world = true;
      entry.droppable.push(...droppable);
    } else {
      byKey.set(key, { card, variant: o.variant, back, playing: cardFromId(card, o.variant)!, copies: 1, sources: [o.source], firstAt: o.acquiredAt, lastAt: o.acquiredAt, world: isWorldCard(o), droppable });
    }
  }
  return [...byKey.values()];
}

/** Extra copies of an entry that can be dropped in a stack: the player always keeps one. */
export const spareCopies = (e: Pick<CollectionEntry, 'droppable' | 'copies'>) => Math.min(e.droppable.length, e.copies - 1);

/** Extra copies across the collection. */
export const countSpares = (entries: readonly CollectionEntry[]) => entries.reduce((n, e) => n + spareCopies(e), 0);

/** What the player owns, as entryKey()s: to mark cards that would be new to them. */
export function ownedKeys(data: GameData, owned: readonly OwnedCard[]): Set<string> {
  return new Set(groupCollection(data, owned).map((e) => entryKey(e.card, e.variant, e.back)));
}

/** Every card a variant can be on (Royal: face cards only). */
export function cardsForVariant(data: GameData, variantId: string): PlayingCard[] {
  const v = getVariant(data, variantId);
  return SUITS.flatMap((suit) => RANKS.filter((r) => !v.ranks || v.ranks.includes(r)).map((rank) => cardFromId(cardId(rank, suit), variantId)!));
}

const sizes = new WeakMap<GameData, Map<string, number>>();

/** How many cards a variant can be on: 52 (Royal: 12). Cached, since game data never changes. */
export function variantSize(data: GameData, variantId: string): number {
  let bySize = sizes.get(data);
  if (!bySize) sizes.set(data, (bySize = new Map(data.variants.map((v) => [v.id, cardsForVariant(data, v.id).length]))));
  return bySize.get(variantId) ?? 0;
}

/** How many cards one back's sets hold, across every variant. */
export const cardsPerBack = (data: GameData) => data.variants.reduce((n, v) => n + variantSize(data, v.id), 0);

/** How many distinct (card, variant, back) cards exist to collect. */
export const collectibleCount = (data: GameData) => cardsPerBack(data) * BACKS.length;

const valid = (data: GameData, card: string, variant: string) => {
  const c = cardFromId(card);
  const v = data.variants.find((x) => x.id === variant);
  return !!c && !!v && (!v.ranks || v.ranks.includes(c.rank));
};

/**
 * The variants an Arcade run uses: the saved deck, keeping only slots the
 * player still owns (an identity switch can take cards away). Before the
 * player has ever saved a deck, it is filled from their oldest finds, so
 * cards they already had keep working.
 */
export function activeDeck(data: GameData, saved: DeckVariants | null, owned: readonly OwnedCard[]): DeckVariants {
  const have = new Set(groupCollection(data, owned).map((e) => `${e.card}:${e.variant}`));
  const out: DeckVariants = {};
  if (saved) {
    for (const [card, variant] of Object.entries(saved)) {
      if (Object.keys(out).length >= data.rules.variantSlots) break;
      if (have.has(`${card}:${variant}`) && valid(data, card, variant)) out[card] = variant;
    }
    return out;
  }
  for (const e of groupCollection(data, owned)) {
    if (Object.keys(out).length >= data.rules.variantSlots) break;
    if (!out[e.card] && valid(data, e.card, e.variant)) out[e.card] = e.variant;
  }
  return out;
}

/**
 * The back each deck slot uses: the one the player chose, if they still own
 * that copy, otherwise the oldest copy's back.
 */
export function activeBacks(data: GameData, deck: DeckVariants, saved: Record<string, string>, owned: readonly OwnedCard[]): Record<string, string> {
  const entries = groupCollection(data, owned);
  const out: Record<string, string> = {};
  for (const [card, variant] of Object.entries(deck)) {
    const mine = entries.filter((e) => e.card === card && e.variant === variant);
    out[card] = mine.find((e) => e.back === saved[card])?.back ?? mine[0]?.back ?? DEFAULT_BACK;
  }
  return out;
}

/** This copy (card, variant and back) is the one in the deck. */
export const inDeck = (deck: DeckVariants, backs: Record<string, string>, e: DeckCopy) =>
  deck[e.card] === e.variant && (backs[e.card] ?? DEFAULT_BACK) === e.back;

export type SlotChange = 'added' | 'removed' | 'replaced' | 'full';

/**
 * Put this exact copy (with its back) in the deck or take it out. The same
 * card and variant with another back swaps the back in.
 */
export function toggleCopy(
  data: GameData,
  deck: DeckVariants,
  backs: Record<string, string>,
  e: DeckCopy,
): { deck: DeckVariants; backs: Record<string, string>; change: SlotChange } {
  if (deck[e.card] === e.variant && (backs[e.card] ?? DEFAULT_BACK) !== e.back) return { deck, backs: { ...backs, [e.card]: e.back }, change: 'replaced' };
  const r = toggleSlot(data, deck, e.card, e.variant);
  const { [e.card]: _old, ...rest } = backs;
  return { ...r, backs: r.change === 'removed' || r.change === 'full' ? (r.change === 'full' ? backs : rest) : { ...rest, [e.card]: e.back } };
}

/**
 * A full deck: put this copy in the place of the card `out`, keeping the
 * slot's position (the deck reads in the order the player built it).
 */
export function swapCopy(
  deck: DeckVariants,
  backs: Record<string, string>,
  out: string,
  e: DeckCopy,
): { deck: DeckVariants; backs: Record<string, string> } {
  const next: DeckVariants = {};
  for (const [card, variant] of Object.entries(deck)) {
    if (card === out) next[e.card] = e.variant;
    else if (card !== e.card) next[card] = variant;
  }
  const { [out]: _out, [e.card]: _in, ...rest } = backs;
  return { deck: next, backs: { ...rest, [e.card]: e.back } };
}

/**
 * Tap a card in the collection: it goes into the deck, comes out again, or
 * replaces the variant already on that card position. A full deck refuses a
 * new position (the player frees a slot first).
 */
export function toggleSlot(data: GameData, deck: DeckVariants, card: string, variant: string): { deck: DeckVariants; change: SlotChange } {
  if (deck[card] === variant) {
    const { [card]: _removed, ...rest } = deck;
    return { deck: rest, change: 'removed' };
  }
  if (deck[card]) return { deck: { ...deck, [card]: variant }, change: 'replaced' };
  if (Object.keys(deck).length >= data.rules.variantSlots) return { deck, change: 'full' };
  return { deck: { ...deck, [card]: variant }, change: 'added' };
}
