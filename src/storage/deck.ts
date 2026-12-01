import type { DeckVariants } from '@/game';
import { readJson, writeJson } from './kv';

/**
 * The player's personal Arcade deck: card position → variant, on this device.
 * null until they first save one (then src/collection/deck.ts fills it from
 * their oldest finds).
 */
const KEY = 'deck';

export function loadDeck(): Promise<DeckVariants | null> {
  return readJson<DeckVariants | null>(KEY, null);
}

export function saveDeck(deck: DeckVariants): Promise<void> {
  return writeJson(KEY, deck);
}

const BACKS_KEY = 'deck-backs';

/** Which back each deck slot uses (card position → back id), when the player chose one. */
export function loadDeckBacks(): Promise<Record<string, string>> {
  return readJson<Record<string, string>>(BACKS_KEY, {});
}

export function saveDeckBacks(backs: Record<string, string>): Promise<void> {
  return writeJson(BACKS_KEY, backs);
}
