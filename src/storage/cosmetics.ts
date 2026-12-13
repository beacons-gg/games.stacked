import type { Rank, Suit } from '@/game';
import { addDeviceCards, loadAllCards, type OwnedCard } from './collection';
import { readJson, writeJson } from './kv';

/**
 * Card backs belong to each card copy (src/cosmetics/catalog.ts), so there is
 * no back to "wear". What's kept here is the one-time thank-you for sharing:
 * your first drop in a stack earns an Art Deco copy of the card you dropped.
 */
const GIFT_KEY = 'first-drop-gift';
/** Builds before per-card backs unlocked Art Deco as a global back; those players get the gift once. */
const LEGACY_KEY = 'cosmetics';

const giftCard = (card: { rank: Rank; suit: Suit; variant: string }, now: number): OwnedCard => ({
  unique: 'gift:first-drop',
  origin: 'device',
  rank: card.rank,
  suit: card.suit,
  variant: card.variant,
  back: 'back-deco',
  room: '',
  source: 'First card shared, thank you',
  minter: '',
  acquiredAt: now,
});

/** Whether the first-drop gift was given (on this phone, or another of the player's). */
export const firstDropGiftGiven = (): Promise<boolean> => readJson<boolean>(GIFT_KEY, false);

/** Mark the gift given (from a backup). It's never taken back. */
export async function replaceFirstDropGift(change: (given: boolean) => boolean): Promise<void> {
  if (change(await firstDropGiftGiven())) await writeJson(GIFT_KEY, true);
}

/** After a drop: the first one earns an Art Deco copy of that card. Returns it, or null if already given. */
export async function giftFirstDrop(card: { rank: Rank; suit: Suit; variant: string }, now = Date.now()): Promise<OwnedCard | null> {
  if (await firstDropGiftGiven()) return null;
  const gift = giftCard(card, now);
  await addDeviceCards([gift]);
  await writeJson(GIFT_KEY, true);
  return gift;
}

/**
 * Players who unlocked the old global Art Deco back get the gift once, on
 * one of their own cards (the oldest), as soon as they have one.
 */
export async function giftLegacyDeco(now = Date.now()): Promise<OwnedCard | null> {
  if (await firstDropGiftGiven()) return null;
  if (!(await readJson<string[]>(LEGACY_KEY, [])).includes('back-deco')) return null;
  const oldest = [...(await loadAllCards())].sort((a, b) => a.acquiredAt - b.acquiredAt)[0];
  return oldest ? giftFirstDrop(oldest, now) : null;
}
