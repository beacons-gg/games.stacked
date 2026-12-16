import { signItemProvenance, walletMinter, type Wallet } from '@beaconsgg/identity';
import type { Room } from '@beaconsgg/protocol-types';
import { ulid } from 'ulid';
import {
  contributedBy,
  loadCollection,
  loadContributions,
  saveContribution,
  storeOwnedCards,
  type Contribution,
  type OwnedCard,
} from '@/storage/collection';
import {
  ALL_CHALLENGES,
  belowMinimumMessage,
  contributionItem,
  poolItems,
  roomId,
  scoreCounts,
  WORLD_CONFIG,
  type ChallengeDefinition,
  type ChallengeRoomState,
  type RoomItem,
} from '@/world';
import { cacheCardsFor } from './caches';
import { getBeacon, originForRoom } from './client';
import { isTrustedReward, ownedFrom, placerOf, sessionExpired } from './trust';

export { SessionExpiredError } from './trust';

/**
 * Challenge operations against Beacon. All shared-state changes go through
 * Beacon's own ops (contribute, collect) and the room's policy; the client
 * never does read-modify-write on shared state.
 */

async function locate(def: ChallengeDefinition) {
  const { client, servers } = await getBeacon();
  const id = roomId(def.room);
  const origin = originForRoom(servers, id);
  if (!origin) throw new Error(`No configured server holds ${id}`);
  return { client, origin, id };
}

export async function readChallengeRoom(def: ChallengeDefinition): Promise<{ room: Room; state: ChallengeRoomState } | null> {
  const { client, origin, id } = await locate(def);
  const room = await client.resolveRoom(origin, id);
  return room ? { room, state: room.state as ChallengeRoomState } : null;
}

/** "Server name · host" for the server holding a challenge, from its signed descriptor. */
export async function challengeHostLabel(def: ChallengeDefinition): Promise<string> {
  const { servers } = await getBeacon();
  const origin = originForRoom(servers, roomId(def.room));
  const entry = servers.find((s) => s.origin === origin);
  const name = entry?.descriptor?.name?.trim();
  return name ? `${name} · ${def.room.host}` : def.room.host;
}

/** Live updates: calls onChange on every delta and after each reconnect (the server sends no snapshot). */
export async function subscribeChallenge(def: ChallengeDefinition, onChange: () => void): Promise<() => void> {
  const { client, origin, id } = await locate(def);
  const socket = client.subscribeRoom(origin, id, () => onChange(), () => onChange());
  return () => socket.disconnect();
}

/**
 * Send one contribution, safely retryable:
 * - one send per run at a time (a double tap shares the first send);
 * - it works from the record saved on this device, never a stale copy;
 * - the signed item and nonce are saved *before* sending (and saving must work);
 * - a retry first re-reads the room, and if the item already arrived it is
 *   simply marked confirmed (never sent twice, see beacon.server#3);
 * - within the replay window the same nonce is reused, so the server answers
 *   with its recorded result instead of applying the op again;
 * - an item minted by another identity (the player switched) that never
 *   arrived is re-minted by this one, so it counts for whoever sends it.
 */
const inFlight = new Map<string, Promise<Contribution>>();

export function sendContribution(def: ChallengeDefinition, wallet: Wallet, runId: string): Promise<Contribution> {
  const key = `${def.id}:${runId}`;
  const running = inFlight.get(key);
  if (running) return running;
  const send = sendOnce(def, wallet, runId).finally(() => inFlight.delete(key));
  inFlight.set(key, send);
  return send;
}

async function sendOnce(def: ChallengeDefinition, wallet: Wallet, runId: string): Promise<Contribution> {
  const saved = (await loadContributions(def.id)).find((c) => c.runId === runId);
  if (!saved) throw new Error('That run isn’t recorded on this device.');
  if (saved.status === 'confirmed') return saved;
  if (!scoreCounts(def, saved.score)) throw new Error(belowMinimumMessage(def));
  const { client, origin, id } = await locate(def);

  let next = saved;
  if (next.item) {
    const room = await client.resolveRoom(origin, id);
    const contents = ((room?.state as ChallengeRoomState | undefined)?.contents ?? []) as RoomItem[];
    if (contents.some((i) => i.unique === next.item!.unique)) {
      next = { ...next, status: 'confirmed' };
      await saveContribution(next);
      return next;
    }
    if (contributedBy(next) !== wallet.account.did) {
      next = { ...next, item: undefined, nonce: undefined, sentAt: undefined };
    } else if (!next.sentAt || Date.now() - next.sentAt > 4 * 60 * 1000) {
      // Past the server's 5-minute replay window a reused nonce is refused, so take a fresh one
      // (safe: we just confirmed the item is not in the room).
      next = { ...next, nonce: ulid(), sentAt: Date.now() };
      await saveContribution(next);
    }
  }
  if (!next.item) {
    const { birth, match } = contributionItem(def, { id: runId, totalScore: next.score });
    const unique = ulid();
    next = {
      ...next,
      status: 'sending',
      nonce: ulid(),
      sentAt: Date.now(),
      item: { unique, birth, match, mintedBy: signItemProvenance({ unique, birth }, walletMinter(wallet)) },
    };
    await saveContribution(next);
  }

  const result = await client.sendOp(origin, wallet, id, 'contribute', { item: next.item }, next.nonce);
  if (!result.ok) throw refusal(result.error, 'contribution', def);
  next = { ...next, status: 'confirmed' };
  await saveContribution(next);
  return next;
}

/** A refused op as a player-facing error. `badsig` means the identity's session expired. */
function refusal(code: string, what: string, def: ChallengeDefinition): Error {
  if (code === 'badsig') return sessionExpired();
  if (code === 'phase')
    return new Error(def.startsAt && Date.parse(def.startsAt) > Date.now() ? 'This challenge hasn’t started yet.' : 'This challenge has ended.');
  return new Error(`The server refused the ${what} (${code}).`);
}

/**
 * Collect this player's reward. An empty grant can also mean an earlier claim
 * went through but its reply was lost, so it then looks in the room for this
 * player's cards that aren't on this device yet. One that is (from an earlier
 * goal) wasn't won by this claim.
 */
export async function collectReward(def: ChallengeDefinition, wallet: Wallet): Promise<OwnedCard[]> {
  const { client, origin, id } = await locate(def);
  const result = await client.sendOp(origin, wallet, id, 'collect', {});
  if (!result.ok) throw refusal(result.error, 'claim', def);
  const granted = ((result.result as { granted?: RoomItem[] } | undefined)?.granted ?? []) as RoomItem[];
  const placer = WORLD_CONFIG.trustedMinters.length ? undefined : await client.resolveRoom(origin, id).then(placerOf, () => undefined);
  const cards = granted.filter((g) => isTrustedReward(g, placer)).map((g) => ownedFrom(g, roomId(def.room), def.title)).filter((c): c is OwnedCard => !!c);
  if (cards.length) {
    await storeOwnedCards(wallet.account.did, cards);
    return cards;
  }
  const room = roomId(def.room);
  const had = new Set((await loadCollection()).map((c) => c.unique));
  return (await syncCollection(wallet, [def])).filter((c) => c.room === room && !had.has(c.unique));
}

/**
 * Rebuild the local collection from Beacon: every reward in a known room
 * whose owner is this player. This is how a collection follows the player to
 * a new device (or identity); Beacon has no per-player inventory index.
 */
export async function syncCollection(wallet: Wallet, defs: ChallengeDefinition[] = ALL_CHALLENGES): Promise<OwnedCard[]> {
  const rooms = defs.map(async (def) => {
    const data = await readChallengeRoom(def);
    if (!data) return [];
    const placer = placerOf(data.room);
    return def.rewards
      .flatMap((t) => poolItems(data.state, t.pool))
      .filter((r) => r.owner === wallet.account.did && isTrustedReward(r, placer))
      .map((r) => ownedFrom(r, roomId(def.room), def.title))
      .filter((c): c is OwnedCard => !!c);
  });
  // A host being down only hides its items for now (the cache keeps them for the same identity).
  const found = (await Promise.allSettled(rooms)).flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  // A full restore also looks in the caches this device has claimed from.
  if (defs === ALL_CHALLENGES) found.push(...(await cacheCardsFor(wallet.account.did)));
  return storeOwnedCards(wallet.account.did, found);
}
