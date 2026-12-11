import { drawPack, MYSTERY_PACK } from '@/collection/packs';
import { DEALER_BACK } from '@/cosmetics/catalog';
import { DEFAULT_GAME_DATA as data, type Rank, type Suit } from '@/game';
import { useSyncExternalStore } from 'react';
import { addDeviceCards, loadStackCards, type OwnedCard } from './collection';
import { installId } from './daily';
import { readJson, serialQueue, writeJsonStrict } from './kv';

/**
 * Rewards for sharing (doc/card-stacks.md), kept on this phone like the rest
 * of the Arcade: no server tracks who dropped what.
 *
 * - Every card dropped in a stack earns a mystery card, once per card (a card
 *   won back and dropped again earns nothing new).
 * - When another player wins a card you dropped, you get a Dealer-back copy
 *   of it, once per card. The phone notices by reading the stacks it dropped
 *   into: a card that's gone was won, unless this player took it back from
 *   that same stack.
 *
 * Mystery and Dealer cards are keepsakes (`keepsake: true`): they can't be
 * dropped (src/collection/deck.ts), so neither reward can feed itself.
 */
const KEY = 'shares';
export const CHECK_EVERY_MS = 5 * 60 * 1000;
/** Stacks read per check: the ones read longest ago first, so every stack gets its turn. */
const STACKS_PER_CHECK = 10;

export interface Share {
  /** The Beacon item dropped (its unique). */
  item: string;
  stackId: string;
  rank: Rank;
  suit: Suit;
  variant: string;
  back?: string;
  droppedAt: number;
  /** waiting: still in the stack; won: another player won it; back: you took it back. */
  status: 'waiting' | 'won' | 'back';
  /** When it was first won (its Dealer copy was given then). */
  wonAt?: number;
  /** The player has seen that it was won. */
  seen?: boolean;
}

/** The list in memory (for useShares), and its first read from storage. */
let cache: Share[] | null = null;
let loading: Promise<Share[]> | null = null;
const listeners = new Set<() => void>();

export function loadShares(): Promise<Share[]> {
  return cache ? Promise.resolve(cache) : (loading ??= readJson<Share[]>(KEY, []).then((s) => (cache = s)));
}

async function save(next: Share[]): Promise<void> {
  await writeJsonStrict(KEY, next);
  cache = next;
  listeners.forEach((l) => l());
}

/** Every change goes through one queue, so a check finishing late never overwrites a drop. */
const serial = serialQueue();

export interface DropReward {
  /** The mystery card earned, or null when this card was dropped before. */
  mystery: OwnedCard | null;
  /** This card was already won once, so its Dealer copy was given then. */
  dealerGiven: boolean;
}

/** After a drop: log it and, the first time this card is dropped, add a mystery card to the collection. */
export function recordDrop(item: string, stackId: string, card: { rank: Rank; suit: Suit; variant: string; back?: string }, now = Date.now()): Promise<DropReward> {
  return serial(async () => {
    const shares = await loadShares();
    const known = shares.find((s) => s.item === item);
    if (known) {
      await save(shares.map((s) => (s === known ? { ...s, stackId, status: 'waiting', droppedAt: now, seen: true } : s)));
      return { mystery: null, dealerGiven: !!known.wonAt };
    }
    // The drop is logged first: it's what a Dealer copy later depends on.
    await save([...shares, { item, stackId, rank: card.rank, suit: card.suit, variant: card.variant, back: card.back, droppedAt: now, status: 'waiting' }]);
    const [drawn] = drawPack(data, MYSTERY_PACK, `${await installId()}:mystery:${item}`);
    const mystery: OwnedCard = {
      unique: `mystery:${item}`,
      origin: 'device',
      rank: drawn.playing.rank,
      suit: drawn.playing.suit,
      variant: drawn.variant,
      back: drawn.back,
      room: '',
      source: 'Mystery card, for sharing',
      minter: '',
      acquiredAt: now,
      keepsake: true,
    };
    await addDeviceCards([mystery]);
    return { mystery, dealerGiven: false };
  });
}

const dealerCard = (s: Share, now: number): OwnedCard => ({
  unique: `dealer:${s.item}`,
  origin: 'device',
  rank: s.rank,
  suit: s.suit,
  variant: s.variant,
  back: DEALER_BACK,
  room: '',
  source: 'Shared and won',
  minter: '',
  acquiredAt: now,
  keepsake: true,
});

/** Reads a stack's items: null when it closed, undefined when it can't be read now. */
export type StackReader = (stackId: string) => Promise<string[] | null | undefined>;

/** Told about cards another player won from this phone's drops, as their Dealer copies arrive. */
const wonListeners = new Set<(won: Share[]) => void>();
export function subscribeCardsWon(listener: (won: Share[]) => void): () => void {
  wonListeners.add(listener);
  return () => {
    wonListeners.delete(listener);
  };
}

let lastCheck = 0;
/** When each stack was last read (this session). */
const readAt = new Map<string, number>();

/**
 * Read the stacks this phone dropped cards into and settle the cards that are
 * gone: won by another player (a Dealer copy joins the collection), or taken
 * back by this player from that stack. At most every few minutes unless
 * `force`. Returns the cards newly won.
 */
export async function checkShares(read: StackReader, { now = Date.now(), force = false } = {}): Promise<Share[]> {
  if (!force && now - lastCheck < CHECK_EVERY_MS) return [];
  lastCheck = now;
  const waiting = (await loadShares()).filter((s) => s.status === 'waiting');
  const stacks = [...new Set(waiting.map((s) => s.stackId))].sort((a, b) => (readAt.get(a) ?? 0) - (readAt.get(b) ?? 0)).slice(0, STACKS_PER_CHECK);
  if (!stacks.length) return [];
  stacks.forEach((id) => readAt.set(id, now));
  // Network reads happen outside the queue; the result is applied to the list as it is then.
  const contents = new Map(await Promise.all(stacks.map(async (id) => [id, await read(id).catch(() => undefined)] as const)));

  return serial(async () => {
    const shares = await loadShares();
    const gone = (s: Share) => {
      const items = contents.get(s.stackId);
      return s.status === 'waiting' && items !== undefined && !items?.includes(s.item);
    };
    if (!shares.some(gone)) return [];
    // A card taken back is a stack card from that same stack.
    const mine = new Map((await loadStackCards()).map((c) => [c.unique, c.room]));
    const won: Share[] = [];
    const next = shares.map((s): Share => {
      if (!gone(s)) return s;
      if (mine.get(s.item) === s.stackId) return { ...s, status: 'back' };
      // Won before, came back round and was dropped again: its Dealer copy was already given.
      if (s.wonAt) return { ...s, status: 'won' };
      const w: Share = { ...s, status: 'won', wonAt: now, seen: false };
      won.push(w);
      return w;
    });
    if (won.length) await addDeviceCards(won.map((s) => dealerCard(s, now)));
    await save(next);
    if (won.length) wonListeners.forEach((l) => l(won));
    return won;
  });
}

/** Change the whole list in one step (merging a backup in), in the same queue as every change. */
export function replaceShares(change: (shares: Share[]) => Share[]): Promise<void> {
  return serial(async () => save(change(await loadShares())));
}

/** The player has seen their won cards. */
export function markSharesSeen(): Promise<void> {
  return serial(async () => {
    const shares = await loadShares();
    if (shares.some((s) => s.seen === false)) await save(shares.map((s) => (s.seen === false ? { ...s, seen: true } : s)));
  });
}

/** For tests. */
export function resetSharesCache(): void {
  cache = null;
  loading = null;
  lastCheck = 0;
  readAt.clear();
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (!cache) loadShares().then(l);
  return () => {
    listeners.delete(l);
  };
}
const snapshot = () => cache;

/** Live list of shares (null until loaded). */
export function useShares(): Share[] | null {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Counts for the screens that sum up sharing. */
export function shareCounts(shares: readonly Share[]) {
  const won = shares.filter((s) => s.status === 'won');
  return {
    dropped: shares.length,
    waiting: shares.filter((s) => s.status === 'waiting').length,
    won: won.length,
    /** Won since the player last looked. */
    fresh: won.filter((s) => s.seen === false).length,
  };
}
