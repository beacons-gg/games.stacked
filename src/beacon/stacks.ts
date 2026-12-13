import { registryOf, selectCoveringServer, serversForCells } from '@beaconsgg/client-sdk';
import { cellsWithinRadius } from '@beaconsgg/geo';
import { signItemProvenance, signRoomProvenance, walletMinter, type Wallet } from '@beaconsgg/identity';
import type { Room } from '@beaconsgg/protocol-types';
import { ulid } from 'ulid';
import { backingUp, syncBackup } from '@/backup/sync';
import { addStackCard, loadHeldCards, removeCard, type OwnedCard, type SignedCardItem } from '@/storage/collection';
import {
  cardBirth,
  checkStackItem,
  DISCOVER_RADIUS_M,
  distanceMeters,
  STACK_CAPACITY,
  STACK_ROOM_TYPE,
  stackCell,
  stackLocation,
  stackPolicy,
  PLAYING_REACTION,
  summarizeStack,
  type StackView,
  type RawStackItem,
} from '@/world';
import { getBeacon, originForRoom, subscribeRoomById } from './client';
import { sessionExpired } from './trust';

/**
 * Card stacks on Beacon (doc/card-stacks.md): find them by position, drop a card
 * in the stack for the player's map cell (placing one if there is none), and
 * take a card after winning the pickup run. Stacks are placed by players, so
 * every card in them is checked (signature, schema, blocked accounts).
 */

export interface NearbyStack extends StackView {
  /** Metres from the point searched around. */
  distance: number;
}

/** A stack we can use: a STACKED room of type stack. (Its cards are checked one by one.) */
const isStack = (room: Room | null): room is Room => !!room && room.type === STACK_ROOM_TYPE && (room.game === undefined || room.game === 'stacked');

function refused(error: string | undefined, what: string): Error {
  if (error === 'badsig') return sessionExpired();
  return new Error(`The server refused ${what} (${error ?? 'unknown'}).`);
}

export async function readStack(id: string, myDid: string | null): Promise<StackView | null> {
  const { client, servers } = await getBeacon();
  const origin = originForRoom(servers, id);
  if (!origin) return null;
  const room = await client.resolveRoom(origin, id);
  return isStack(room) ? summarizeStack(room, myDid) : null;
}

/** Stacks within `radiusM` of a point, nearest first. Discovery sends map cells, never the position. */
export async function discoverStacks(center: { lat: number; lng: number }, myDid: string | null, radiusM = DISCOVER_RADIUS_M): Promise<NearbyStack[]> {
  const { client, servers } = await getBeacon();
  const cells = cellsWithinRadius(center, radiusM, { maxCells: 64 });
  const origins = serversForCells(registryOf(servers), cells);
  const found = await Promise.allSettled(origins.map((o) => client.discoverCells(o, cells, { rooms: [STACK_ROOM_TYPE], scouts: false })));
  const summaries = new Map<string, { id: string; location: { lat: number; lng: number } }>();
  for (const r of found) if (r.status === 'fulfilled') for (const room of r.value.rooms) summaries.set(room.id, room);
  const near = [...summaries.values()]
    .map((s) => ({ ...s, distance: distanceMeters(center, s.location) }))
    .filter((s) => s.distance <= radiusM)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 30);
  const views = await Promise.allSettled(near.map((s) => readStack(s.id, myDid)));
  return views
    .flatMap((v, i) => (v.status === 'fulfilled' && v.value && v.value.cards.length ? [{ ...v.value, distance: near[i].distance }] : []))
    .sort((a, b) => a.distance - b.distance);
}

/** The signed item to drop: a stack card as it arrived, or a new item this player signs now. */
export function itemForDrop(card: OwnedCard, wallet: Wallet): SignedCardItem {
  if (card.item) return card.item;
  const unique = ulid();
  const birth = { ...cardBirth(card, card.source.startsWith('Daily Pack') ? 'pack' : 'objective') } as Record<string, unknown>;
  return { unique, birth, mintedBy: signItemProvenance({ unique, birth }, walletMinter(wallet)), match: { class: 'card' } };
}

/** How long a drop waits for the backup to catch up before it goes ahead with what this phone knows. */
const CATCH_UP_MS = 4000;

export interface DropResult {
  stackId: string;
  /** This player placed a new stack (there was none with room in their cell). */
  placed: boolean;
  /** The Beacon item now in the stack (its unique). */
  item: string;
}

/**
 * Drop one copy in the stack for the player's map cell: an open stack there with
 * room gets the card; otherwise the player places a new stack at the cell's
 * center with the card inside. The copy leaves the collection once the
 * server has it. `playingSec` is for tests: a short reaction ttl on a newly placed stack.
 */
export async function dropCard(wallet: Wallet, position: { lat: number; lng: number }, card: OwnedCard, playingSec?: number): Promise<DropResult> {
  if (!card.origin || card.origin === 'world') throw new Error('Challenge and cache rewards stay in your collection.');
  // Another of the player's devices may have dropped this copy: catch up with the backup first, when a server answers soon.
  if (backingUp()) await Promise.race([syncBackup(), new Promise((r) => setTimeout(r, CATCH_UP_MS))]);
  if (!(card.unique in (await loadHeldCards()).cards)) throw new Error('This card was already left in a stack from another of your devices.');
  const { client, servers } = await getBeacon();
  const cell = stackCell(position);
  const location = stackLocation(cell);
  const origin = selectCoveringServer(registryOf(servers), location);
  if (!origin) throw new Error('No STACKED server covers this spot yet.');
  const item = itemForDrop(card, wallet);

  const here = await client.discoverCells(origin, [cell], { rooms: [STACK_ROOM_TYPE], scouts: false }).catch(() => ({ rooms: [] as { id: string }[] }));
  for (const summary of here.rooms) {
    const room = await client.resolveRoom(origin, summary.id).catch(() => null);
    if (!isStack(room) || ((room.state as { contents?: unknown[] }).contents?.length ?? 0) >= STACK_CAPACITY) continue;
    const r = await client.sendOpWithRetry(origin, wallet, summary.id, 'add', { item });
    if (r.ok) {
      await removeCard(card.unique);
      return { stackId: summary.id, placed: false, item: item.unique };
    }
    if (r.error === 'badsig') throw refused(r.error, 'the drop');
    // full or expired (someone filled or emptied it meanwhile): try the next stack, or place one.
  }

  const unique = ulid();
  // Fitted to the server: one before 1.2.0 refuses a reaction ttl.
  const policy = stackPolicy({ playingSec, capabilities: servers.find((s) => s.origin === origin)?.descriptor?.capabilities ?? [] });
  const placed = await client.placeRoom(origin, wallet, {
    type: STACK_ROOM_TYPE,
    unique,
    mintedBy: signRoomProvenance({ unique, kind: STACK_ROOM_TYPE, policy }, walletMinter(wallet)),
    location,
    policy,
    initialContents: [item],
  } as Parameters<typeof client.placeRoom>[2]);
  if (!placed.ok || !placed.id) throw refused(placed.error, 'the new stack');
  await removeCard(card.unique);
  return { stackId: placed.id, placed: true, item: item.unique };
}

/**
 * The items in a stack right now, to see which shared cards were won:
 * `null` when the stack has closed (its last card was taken), `undefined`
 * when it can't be read now (no server for it, offline).
 */
export async function stackItems(id: string): Promise<string[] | null | undefined> {
  try {
    const { client, servers } = await getBeacon();
    const origin = originForRoom(servers, id);
    if (!origin) return undefined;
    const room = await client.resolveRoom(origin, id);
    if (!room) return null;
    if (!isStack(room)) return undefined;
    return ((room.state as { contents?: { unique?: unknown }[] }).contents ?? []).flatMap((c) => (typeof c.unique === 'string' ? [c.unique] : []));
  } catch {
    return undefined;
  }
}

/**
 * Tell others at this stack that a pickup run started (best-effort: never
 * blocks play). A reaction must point at a card in the stack. On a stack with
 * a reaction ttl a repeat refreshes the player's reaction; on an older stack a
 * repeat on the same card keeps the first one's time, so each attempt reacts
 * on a random card.
 */
export async function announcePlaying(wallet: Wallet, stackId: string, cards: readonly string[]): Promise<void> {
  if (!cards.length) return;
  const target = cards[Math.floor(Math.random() * cards.length)];
  try {
    const { client, servers } = await getBeacon();
    const origin = originForRoom(servers, stackId);
    if (origin) await client.sendOp(origin, wallet, stackId, 'react', { target, kind: PLAYING_REACTION });
  } catch {
    // Only a nicety.
  }
}

/**
 * Take a card after winning the pickup run. Refused when someone else took it
 * first (pick another), or the stack closed when its last card went.
 */
export async function takeCard(wallet: Wallet, stackId: string, unique: string): Promise<OwnedCard> {
  const { client, servers } = await getBeacon();
  const origin = originForRoom(servers, stackId);
  if (!origin) throw new Error('This stack’s server isn’t in your list.');
  const r = await client.sendOpWithRetry(origin, wallet, stackId, 'take', { item: unique });
  if (!r.ok) {
    if (r.error === 'expired' || r.error === 'unknownRoom') throw new Error('The stack is empty now: someone took the last card.');
    if (r.error === 'gone' || r.error === 'empty' || r.error === 'invalid') throw new Error('Someone took that card first. Pick another.');
    throw refused(r.error, 'the pickup');
  }
  const raw = (r.result as { item?: RawStackItem } | undefined)?.item;
  const checked = raw ? checkStackItem(raw) : null;
  if (!checked) throw new Error('That card didn’t check out, so it wasn’t kept.');
  const owned: OwnedCard = {
    unique: checked.unique,
    origin: 'stack',
    rank: checked.card.rank,
    suit: checked.card.suit,
    variant: checked.card.variant,
    back: checked.card.back,
    room: stackId,
    source: 'A card stack',
    minter: checked.minter,
    acquiredAt: Date.now(),
    item: checked.item,
  };
  await addStackCard(owned);
  return owned;
}

/** Live updates for one stack: calls onChange on every change and reconnect. */
export const subscribeStack = (id: string, onChange: () => void) => subscribeRoomById(id, onChange, 'stack');
