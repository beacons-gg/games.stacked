/**
 * What a card means for the player's collection, as pure functions: the seal
 * on a card they can win, pick or were just given (src/components/card-seal.tsx).
 * A variant is its own card (a Neon 7♥ says nothing about a Foil 7♥), and so is
 * each back of it.
 */
import { BACKS, backName, nextFrame, normalizeBack, type FrameTier } from '@/cosmetics/catalog';
import { cardId, type GameData, type Rank, type Suit } from '@/game';
import type { OwnedCard } from '@/storage/collection';
import { copyKey, entryKey, groupCollection } from './deck';

/** What the player holds, as the seals need it. */
export interface Holdings {
  /** Copies held now, by entryKey(). */
  held: Readonly<Record<string, number>>;
  /** Every copy ever held, by copyKey(): their uniques. Frames count these. */
  ever: Readonly<Record<string, readonly string[]>>;
}

/**
 * new: not in the collection, with any back. back: held, but not with this
 * back. frame: this copy earns the card its silver or gold frame. have: held
 * already, with this back. last: the only copy held with this back (dropping it).
 */
export interface Seal {
  kind: 'new' | 'back' | 'frame' | 'have' | 'last';
  /** Copies held with this back, counting this one if it was just given. */
  copies: number;
  /** On a card just given: it's the player's already. */
  given?: boolean;
  /** The other backs the player has it with. */
  backs: readonly string[];
  /** The frame this copy earns, and which copy it is (5th, 10th). */
  frame?: { tier: FrameTier; nth: number };
}

export const NEW_SEAL: Seal = { kind: 'new', copies: 0, backs: [] };
export const LAST_SEAL: Seal = { kind: 'last', copies: 1, backs: [] };

export interface SealCard {
  rank: Rank;
  suit: Suit;
  variant: string;
  back?: string;
  /** The copy's id, when it has one: a signed card won back from a stack doesn't count towards a frame again. */
  unique?: string;
}

/** The player's holdings, leaving out the copies in `except` (cards just given: their seals say what they added). */
export function holdingsOf(data: GameData, owned: readonly OwnedCard[], ever: Holdings['ever'], except: readonly string[] = []): Holdings {
  const out = new Set(except);
  const entries = groupCollection(data, owned.filter((o) => !out.has(o.unique)));
  return {
    held: Object.fromEntries(entries.map((e) => [entryKey(e.card, e.variant, e.back), e.copies])),
    ever: Object.fromEntries(Object.entries(ever).map(([k, uniques]) => [k, uniques.filter((u) => !out.has(u))])),
  };
}

/** The seal on a card the player could get. */
export function sealFor(h: Holdings, card: SealCard): Seal {
  const keyFor = (back: string | undefined) => entryKey(cardId(card.rank, card.suit), card.variant, back);
  const copies = h.held[keyFor(card.back)] ?? 0;
  const backs = BACKS.map((b) => b.id).filter((b) => b !== normalizeBack(card.back) && h.held[keyFor(b)]);
  const ever = h.ever[copyKey(card)] ?? [];
  const nth = ever.length + 1;
  const next = card.unique && ever.includes(card.unique) ? null : nextFrame(ever.length);
  const frame = next?.copies === nth ? { tier: next.tier, nth } : undefined;
  const kind = !copies && !backs.length ? 'new' : frame ? 'frame' : !copies ? 'back' : 'have';
  return { kind, copies, backs, frame };
}

/** The seals on cards the player was just given, in order. `h` is what they held before. */
export function givenSeals(h: Holdings, cards: readonly (SealCard & { unique: string })[]): Seal[] {
  let now = h;
  return cards.map((c) => {
    const seal = sealFor(now, c);
    const copies = seal.copies + 1;
    const key = copyKey(c);
    now = {
      held: { ...now.held, [entryKey(cardId(c.rank, c.suit), c.variant, c.back)]: copies },
      ever: { ...now.ever, [key]: [...(now.ever[key] ?? []), c.unique] },
    };
    return { ...seal, copies, given: true };
  });
}

/** A seal in words: under a picked card, and for screen readers. */
export function describeSeal({ kind, copies, given, backs, frame }: Seal): string {
  if (kind === 'last') return 'Your only one with this back.';
  const before = given ? copies - 1 : copies;
  const standing = before
    ? `You have ${copies} with this back.`
    : !backs.length
      ? 'New to your collection.'
      : `New back: you have it in ${backs.length > 2 ? `${backs.length} others` : backs.map(backName).join(' and ')}.`;
  return frame ? `${standing} Earns the ${frame.tier} frame.` : standing;
}
