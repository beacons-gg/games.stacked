import { DEFAULT_GAME_DATA, isKnownVariant, type DeckVariants } from '@/game';
import { readJson, serialQueue, writeJson } from './kv';

/**
 * The player's personal Arcade deck: card position → variant, on this device.
 * null until they first save one (then src/collection/deck.ts fills it from
 * their oldest finds).
 */
const KEY = 'deck';

/** The saved deck, without slots of a retired variant (Glass): those cards play plain again. */
export async function loadDeck(): Promise<DeckVariants | null> {
  const deck = await readJson<DeckVariants | null>(KEY, null);
  return deck && Object.fromEntries(Object.entries(deck).filter(([, v]) => isKnownVariant(DEFAULT_GAME_DATA, v)));
}

function saveDeck(deck: DeckVariants): Promise<void> {
  return writeJson(KEY, deck);
}

const BACKS_KEY = 'deck-backs';

/** Which back each deck slot uses (card position → back id), when the player chose one. */
export function loadDeckBacks(): Promise<Record<string, string>> {
  return readJson<Record<string, string>>(BACKS_KEY, {});
}

function saveDeckBacks(backs: Record<string, string>): Promise<void> {
  return writeJson(BACKS_KEY, backs);
}

const AT_KEY = 'deck-at';
const writes = serialQueue();

/** The time last, so a save that fails halfway never makes an old deck look new. */
async function writeDeck(deck: DeckVariants, backs: Record<string, string>, at: number) {
  await Promise.all([saveDeck(deck), saveDeckBacks(backs)]);
  await writeJson(AT_KEY, at);
}

/** Save a deck change: its cards and their backs, and when (a backup keeps the latest deck of any device). */
export function saveDeckAndBacks(deck: DeckVariants, backs: Record<string, string>, now = Date.now()): Promise<void> {
  return writes(() => writeDeck(deck, backs, now));
}

export interface SavedDeck {
  /** When it was saved: 1 for a deck saved before the time was kept. */
  at: number;
  variants: DeckVariants;
  backs: Record<string, string>;
}

async function readSavedDeck(): Promise<SavedDeck | null> {
  const [variants, backs, at] = await Promise.all([readJson<DeckVariants | null>(KEY, null), loadDeckBacks(), readJson<number>(AT_KEY, 1)]);
  return variants && { at, variants, backs };
}

/** The deck as saved, for the backup; null before the player saved one. */
export const loadSavedDeck = (): Promise<SavedDeck | null> => writes(readSavedDeck);

const replacedListeners = new Set<() => void>();

/**
 * Told when the deck was replaced from elsewhere (another phone's, from a
 * backup), so a screen that edits it builds on that one. Its own saves don't
 * tell it: it already shows them.
 */
export function subscribeDeckReplaced(listener: () => void): () => void {
  replacedListeners.add(listener);
  return () => {
    replacedListeners.delete(listener);
  };
}

/** Change the saved deck in one step (merging a backup in), keeping the time it comes with. */
export function replaceSavedDeck(change: (deck: SavedDeck | null) => SavedDeck | null): Promise<void> {
  return writes(async () => {
    const deck = change(await readSavedDeck());
    if (!deck) return;
    await writeDeck(deck.variants, deck.backs, deck.at);
    replacedListeners.forEach((l) => l());
  });
}
