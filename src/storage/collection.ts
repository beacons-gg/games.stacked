import { copyKey } from '@/collection/deck';
import { givenSeals, holdingsOf, type Holdings, type Seal, type SealCard } from '@/collection/seals';
import { frameFor, type FrameTier } from '@/cosmetics/catalog';
import { DEFAULT_GAME_DATA, isKnownVariant, type Rank, type Suit } from '@/game';
import { readJson, serialQueue, writeJson, writeJsonStrict } from './kv';

/** Device and stack cards change through one queue: rewards can land together (a drop's mystery card, a Dealer copy). */
const cardQueue = serialQueue();

const cardListeners = new Set<() => void>();

/** Told after the cards held change (a reward, a drop, a backup merged in), for a screen that shows them. */
export function subscribeCards(listener: () => void): () => void {
  cardListeners.add(listener);
  return () => {
    cardListeners.delete(listener);
  };
}
const cardsChanged = () => cardListeners.forEach((l) => l());

/** A change to the held cards, in the queue: the copies held counted, then the listeners told. */
const cardWrites = <T>(fn: () => Promise<T>): Promise<T> =>
  cardQueue(async () => {
    const result = await fn();
    await noteCopies([...(await loadDeviceCards()), ...(await loadStackCards())]);
    return result;
  }).finally(cardsChanged);

/** A card as a signed Beacon item. */
export interface SignedCardItem {
  unique: string;
  birth: Record<string, unknown>;
  mintedBy: { id: string; sig: string };
  match?: { class?: string };
}

/**
 * Local cache of the player's collectible card variants. The source of truth
 * is Beacon (signed items whose owner is the player's DID); this cache lets the
 * collection and Arcade deck work offline, and syncCollection rebuilds it.
 */
export interface OwnedCard {
  unique: string;
  /**
   * 'world': a signed Beacon item owned by the player's identity (follows them
   * to any device). 'device': drawn on this device (daily packs, objective
   * rewards), signed by the player only when it's dropped on the map.
   * 'stack': won from a stack on the map; this phone holds its signed item (`item`)
   * and can drop it again. Absent on older records, which are all World cards.
   */
  origin?: 'world' | 'device' | 'stack';
  /** The card's back (a back cosmetic id). Absent on cards from before backs: Classic. */
  back?: string;
  /** A thank-you for sharing (a mystery or Dealer card): it stays with the player and can't be dropped. */
  keepsake?: true;
  /** A stack card's signed Beacon item, exactly as it arrived (never repaired). */
  item?: SignedCardItem;
  rank: Rank;
  suit: Suit;
  variant: string;
  /** Where it came from: a room id on some Beacon host ('' for device cards). */
  room: string;
  source: string;
  minter: string;
  acquiredAt: number;
}

const KEY = 'collection';

/**
 * Cards of a variant this version doesn't know (Glass, retired) are dropped as
 * they load, so nothing shows or plays them, and the next write leaves them out.
 */
const known = (cards: OwnedCard[]) => cards.filter((c) => isKnownVariant(DEFAULT_GAME_DATA, c.variant));

export async function loadCollection(): Promise<OwnedCard[]> {
  return known(await readJson<OwnedCard[]>(KEY, []));
}

/** Merge newly confirmed cards in (by unique). Returns the full collection. */
export async function addOwnedCards(cards: OwnedCard[]): Promise<OwnedCard[]> {
  const current = await loadCollection();
  const known = new Set(current.map((c) => c.unique));
  const next = [...current, ...cards.filter((c) => !known.has(c.unique))];
  await writeJson(KEY, next);
  await noteCopies(next);
  cardsChanged();
  return next;
}

const OWNER_KEY = 'collection-owner';

/**
 * Put cards confirmed on Beacon for `did` into the cache. The cache remembers
 * whose cards it holds: for the same identity it merges (so a host being down
 * never wipes cards), for a different identity it starts over (the previous
 * identity's cards aren't this player's).
 */
export async function storeOwnedCards(did: string, cards: OwnedCard[]): Promise<OwnedCard[]> {
  const owner = await readJson<string | null>(OWNER_KEY, null);
  if (owner !== did) await writeJson(OWNER_KEY, did);
  if (owner !== null && owner !== did) {
    await writeJson(KEY, cards);
    await noteCopies(cards);
    cardsChanged();
    return cards;
  }
  return addOwnedCards(cards);
}

// ── Challenge contributions ──────────────────────────────────────────────

/**
 * A finished challenge run on its way to the shared total. Kept locally so a
 * run finished offline (or a request that timed out) is never lost or sent
 * twice: before re-sending, the client re-reads the room and checks whether
 * the item already arrived.
 */
export interface Contribution {
  challengeId: string;
  runId: string;
  score: number;
  finishedAt: number;
  status: 'draft' | 'sending' | 'confirmed';
  /** The signed item, once minted; re-sent as-is. */
  item?: { unique: string; birth: Record<string, unknown>; mintedBy: { id: string; sig: string }; match: unknown };
  nonce?: string;
  sentAt?: number;
}

const CONTRIB_KEY = 'contributions';

export async function loadContributions(challengeId?: string): Promise<Contribution[]> {
  const all = await readJson<Contribution[]>(CONTRIB_KEY, []);
  return challengeId ? all.filter((c) => c.challengeId === challengeId) : all;
}

/** Throws if it can't be stored: a signed item must be on disk before it is sent. */
export async function saveContribution(c: Contribution): Promise<void> {
  const all = await readJson<Contribution[]>(CONTRIB_KEY, []);
  const i = all.findIndex((x) => x.challengeId === c.challengeId && x.runId === c.runId);
  if (i >= 0) all[i] = c;
  else all.push(c);
  await writeJsonStrict(CONTRIB_KEY, all);
}

/** Which identity a contribution was minted by (null while it's an unsent draft). */
export const contributedBy = (c: Contribution): string | null => c.item?.mintedBy.id ?? null;

/** Record a finished challenge run locally (offline-safe). Sent when the player chooses to contribute. */
export async function recordChallengeRun(def: { id: string }, run: { id: string; totalScore: number }): Promise<Contribution> {
  const existing = (await loadContributions(def.id)).find((c) => c.runId === run.id);
  if (existing) return existing;
  const draft: Contribution = {
    challengeId: def.id,
    runId: run.id,
    score: Math.floor(run.totalScore),
    finishedAt: Date.now(),
    status: 'draft',
  };
  await saveContribution(draft);
  return draft;
}

// ── Caches this device has claimed from ──────────────────────────────────

const CACHE_ROOMS_KEY = 'cache-rooms';

/** Cache rooms a card was claimed from, so "restore my cards" can look there again. */
export async function loadCacheRooms(): Promise<string[]> {
  return readJson<string[]>(CACHE_ROOMS_KEY, []);
}

const cacheRoomWrites = serialQueue();

export function replaceCacheRooms(change: (rooms: string[]) => string[]): Promise<void> {
  return cacheRoomWrites(async () => writeJson(CACHE_ROOMS_KEY, change(await loadCacheRooms())));
}

export function rememberCacheRoom(roomId: string): Promise<void> {
  return replaceCacheRooms((rooms) => (rooms.includes(roomId) ? rooms : [...rooms, roomId]));
}

// ── Device cards (daily packs) ───────────────────────────────────────────

const DEVICE_KEY = 'device-cards';

/** Cards drawn on this device: not signed, not tied to an identity, kept when the identity changes. */
export async function loadDeviceCards(): Promise<OwnedCard[]> {
  return known(await readJson<OwnedCard[]>(DEVICE_KEY, []));
}

/** Add device cards, idempotently (by unique). Throws if it can't be stored, so a pack is never half-saved silently. */
export function addDeviceCards(cards: OwnedCard[]): Promise<OwnedCard[]> {
  return cardWrites(async () => {
    const current = await loadDeviceCards();
    const known = new Set(current.map((c) => c.unique));
    const next = [...current, ...cards.filter((c) => !known.has(c.unique)).map((c) => ({ ...c, origin: 'device' as const }))];
    await writeJsonStrict(DEVICE_KEY, next);
    return next;
  });
}

// ── Cards won from stacks ──────────────────────────────────────────────────

const STACK_KEY = 'stack-cards';

/** Cards won from stacks: held on this phone as signed items, kept when the identity changes. */
export async function loadStackCards(): Promise<OwnedCard[]> {
  return known(await readJson<OwnedCard[]>(STACK_KEY, []));
}

/** Keep a card won from a stack. Throws if it can't be stored: the stack no longer has it. */
export function addStackCard(card: OwnedCard): Promise<void> {
  return cardWrites(async () => {
    const current = await loadStackCards();
    if (current.some((c) => c.unique === card.unique)) return;
    await writeJsonStrict(STACK_KEY, [...current, { ...card, origin: 'stack' as const }]);
  });
}

const GONE_KEY = 'cards-gone';

/**
 * A card left this phone (dropped in a stack). Only device and stack cards can be
 * dropped; World cards stay in their Beacon room. The copy that left is noted
 * by its `acquiredAt`, so a backup from another device never brings it back,
 * while a copy won back later (acquired after it) counts again
 * (src/backup/merge.ts). Both times come from the card itself, never compared
 * with another phone's clock.
 */
export function removeCard(unique: string): Promise<void> {
  return cardWrites(async () => {
    const [device, stack, gone] = await Promise.all([loadDeviceCards(), loadStackCards(), loadGone()]);
    const copy = [...device, ...stack].find((c) => c.unique === unique);
    if (!copy) return;
    // First, best-effort: the card is in the stack already, and that's what counts.
    await writeJson(GONE_KEY, { ...gone, [unique]: Math.max(copy.acquiredAt, gone[unique] ?? 0) });
    if (device.includes(copy)) await writeJsonStrict(DEVICE_KEY, device.filter((c) => c !== copy));
    else await writeJsonStrict(STACK_KEY, stack.filter((c) => c !== copy));
  });
}

/** The `acquiredAt` of the last copy of each card that left this phone, by unique. */
export function loadGone(): Promise<Record<string, number>> {
  return readJson<Record<string, number>>(GONE_KEY, {});
}

/** The device and stack cards held, by unique, and when cards left: what a backup keeps of them. */
export interface HeldCards {
  cards: Record<string, OwnedCard>;
  gone: Record<string, number>;
}

async function loadHeld(): Promise<HeldCards> {
  const [device, stack, gone] = await Promise.all([loadDeviceCards(), loadStackCards(), loadGone()]);
  return { cards: Object.fromEntries([...device, ...stack].map((c) => [c.unique, c])), gone };
}

export const loadHeldCards = (): Promise<HeldCards> => cardQueue(loadHeld);

/** Change the held cards in one step (merging a backup in), in the same queue as every card change. */
export function replaceHeldCards(change: (held: HeldCards) => HeldCards): Promise<void> {
  return cardWrites(async () => {
    const next = change(await loadHeld());
    const list = Object.values(next.cards).sort((a, b) => a.acquiredAt - b.acquiredAt || (a.unique < b.unique ? -1 : 1));
    await writeJsonStrict(DEVICE_KEY, list.filter((c) => c.origin === 'device'));
    await writeJsonStrict(STACK_KEY, list.filter((c) => c.origin === 'stack'));
    await writeJsonStrict(GONE_KEY, next.gone);
  });
}

/** Everything the player can put in their deck: World cards, device cards and cards won from stacks. */
export async function loadAllCards(): Promise<OwnedCard[]> {
  const [world, device, stack] = await Promise.all([loadCollection(), loadDeviceCards(), loadStackCards()]);
  const all = [...world, ...device, ...stack];
  // Cards arriving are counted as they're stored; this catches those held from before that.
  noteCopies(all);
  return all;
}

// ── Copies ever collected ────────────────────────────────────────────────

const LEDGER_KEY = 'card-ledger';
let ledger: Promise<Record<string, string[]>> | null = null;
const loadLedger = () => (ledger ??= readJson<Record<string, string[]>>(LEDGER_KEY, {}));

const copyLedger = (all: Record<string, string[]>) => Object.fromEntries(Object.entries(all).map(([k, v]) => [k, [...v]]));

/** The ledger, a copy (for the backup). */
export const loadLedgerCopies = (): Promise<Record<string, string[]>> => loadLedger().then(copyLedger);

/** Change the whole ledger (merging a backup in). */
export async function replaceLedger(change: (all: Record<string, string[]>) => Record<string, string[]>): Promise<void> {
  const all = await loadLedger();
  const next = change(copyLedger(all));
  // The one object in memory is the ledger every reader shares: change it in place.
  for (const k of Object.keys(all)) delete all[k];
  Object.assign(all, next);
  await writeJson(LEDGER_KEY, all);
  cardsChanged();
}

/**
 * Every copy this phone has ever held, by card and variant (by unique, so a
 * re-sync never counts one twice). Dropping a copy never lowers it, so a
 * milestone such as a gold border stays earned.
 */
export async function loadCopiesEver(): Promise<Record<string, number>> {
  const all = await loadLedger();
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.length]));
}

export const copiesEverOf = (counts: Record<string, number>, c: Pick<OwnedCard, 'rank' | 'suit' | 'variant'>) => counts[copyKey(c)] ?? 0;

/** The frame a card variant has earned (a plain card has none). */
export const frameOfCard = (counts: Record<string, number>, c: { rank: Rank; suit: Suit; variant?: string }): FrameTier | null =>
  c.variant ? frameFor(copiesEverOf(counts, { rank: c.rank, suit: c.suit, variant: c.variant })) : null;

/** What the player holds, for the seals on cards (src/collection/seals.ts). `except`: copies just given, left out. */
export async function loadHoldings(except?: readonly string[]): Promise<Holdings> {
  const owned = await loadAllCards();
  return holdingsOf(DEFAULT_GAME_DATA, owned, await loadLedger(), except);
}

/** The seals on cards just given (or about to be), in order: what each adds to the rest of the collection. */
export async function loadGivenSeals(cards: readonly (SealCard & { unique: string })[]): Promise<Seal[]> {
  return givenSeals(await loadHoldings(cards.map((c) => c.unique)), cards);
}

/** Add cards held to the lifetime count: when they arrive, and whenever the collection is read. */
async function noteCopies(cards: readonly OwnedCard[]): Promise<void> {
  const all = await loadLedger();
  let changed = false;
  for (const c of cards) {
    const k = copyKey(c);
    const seen = (all[k] ??= []);
    if (!seen.includes(c.unique)) {
      seen.push(c.unique);
      changed = true;
    }
  }
  if (changed) await writeJson(LEDGER_KEY, all);
}

/** Tests only: forget the in-memory ledger so the next read comes from storage. */
export function resetCopiesCache() {
  ledger = null;
}
