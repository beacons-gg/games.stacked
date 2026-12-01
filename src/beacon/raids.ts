import { registryOf, selectCoveringServer, serversForCells } from '@beaconsgg/client-sdk';
import { cellsWithinRadius } from '@beaconsgg/geo';
import { signItemProvenance, signRoomProvenance, walletMinter, type Wallet } from '@beaconsgg/identity';
import type { Room } from '@beaconsgg/protocol-types';
import { ulid } from 'ulid';
import { DISCOVER_RADIUS_M, distanceMeters, itemTime, RAID_OPEN_SEC, RAID_ROOM_TYPE, raidPolicy, raidScoreItem, stackCell, stackLocation, summarizeRaid, type RaidView } from '@/world';
import { clearRaidScore, pendingRaidScores } from '@/storage/raids';
import { getBeacon, originForRoom, subscribeRoomById } from './client';
import { SessionExpiredError } from './trust';

/**
 * Raids on Beacon (doc/raids.md): start one at the player's map square, find
 * the ones nearby, follow one live and add raid-run scores to it. Anyone can
 * start a raid, so every score in one is checked (src/world/raids).
 */

export interface NearbyRaid extends RaidView {
  /** Metres from the point searched around. */
  distance: number;
}

const isRaid = (room: Room | null): room is Room => !!room && room.type === RAID_ROOM_TYPE && (room.game === undefined || room.game === 'stacked');

/** The raid's scoring has closed: a score for it can't be sent any more. */
export class RaidClosedError extends Error {}

function refused(error: string | undefined, what: string): Error {
  if (error === 'badsig') return new SessionExpiredError('Your session expired. Unlock your identity again to continue.');
  if (error === 'phase' || error === 'expired' || error === 'unknownRoom') return new RaidClosedError('This raid is over: scores are closed.');
  if (error === 'full') return new Error('This raid’s party is full (6 players).');
  return new Error(`The server refused ${what} (${error ?? 'unknown'}).`);
}

/** Start a raid at the center of the player's map square (never where they stand). */
export async function startRaid(wallet: Wallet, position: { lat: number; lng: number }, policy = raidPolicy()): Promise<string> {
  const { client, servers } = await getBeacon();
  const location = stackLocation(stackCell(position));
  const origin = selectCoveringServer(registryOf(servers), location);
  if (!origin) throw new Error('No STACKED server covers this spot yet.');
  const unique = ulid();
  const placed = await client.placeRoom(origin, wallet, {
    type: RAID_ROOM_TYPE,
    unique,
    mintedBy: signRoomProvenance({ unique, kind: RAID_ROOM_TYPE, policy }, walletMinter(wallet)),
    location,
    policy,
    name: 'Raid',
  } as Parameters<typeof client.placeRoom>[2]);
  if (!placed.ok || !placed.id) throw refused(placed.error, 'the raid');
  return placed.id;
}

/** A raid as it stands, or null when it has closed (or isn't a raid). */
export async function readRaid(id: string, now = Date.now()): Promise<RaidView | null> {
  const { client, servers } = await getBeacon();
  const origin = originForRoom(servers, id);
  if (!origin) return null;
  const room = await client.resolveRoom(origin, id);
  return isRaid(room) ? summarizeRaid(room, now) : null;
}

/** When a raid started, from its id (a ULID; 0 if it isn't one). */
const startedAt = (id: string) => itemTime(id.split('@')[0]) ?? 0;

/** Raids within `radiusM` of a point that still take scores, nearest first. Discovery sends map cells, never the position. */
export async function discoverRaids(center: { lat: number; lng: number }, radiusM = DISCOVER_RADIUS_M, now = Date.now()): Promise<NearbyRaid[]> {
  const { client, servers } = await getBeacon();
  const cells = cellsWithinRadius(center, radiusM, { maxCells: 64 });
  const origins = serversForCells(registryOf(servers), cells);
  const found = await Promise.allSettled(origins.map((o) => client.discoverCells(o, cells, { rooms: [RAID_ROOM_TYPE], scouts: false })));
  const summaries = new Map<string, { id: string; location: { lat: number; lng: number } }>();
  for (const r of found) if (r.status === 'fulfilled') for (const room of r.value.rooms) summaries.set(room.id, room);
  const near = [...summaries.values()]
    // A raid's id says when it started (a ULID): skip ones whose scoring is over before reading them.
    .filter((s) => startedAt(s.id) > now - RAID_OPEN_SEC * 1000)
    .map((s) => ({ ...s, distance: distanceMeters(center, s.location) }))
    .filter((s) => s.distance <= radiusM)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 20);
  const views = await Promise.allSettled(near.map((s) => readRaid(s.id, now)));
  return views
    // Still in distance order: allSettled and flatMap keep it.
    .flatMap((v, i) => (v.status === 'fulfilled' && v.value?.open ? [{ ...v.value, distance: near[i].distance }] : []));
}

/** Add a raid run's score, signed by the player. Safe to resend: the same run id always makes the same item. */
export async function sendRaidScore(wallet: Wallet, raidId: string, run: { id: string; score: number }): Promise<void> {
  const { client, servers } = await getBeacon();
  const origin = originForRoom(servers, raidId);
  if (!origin) throw new Error('This raid’s server isn’t in your list.');
  const { birth, match } = raidScoreItem(raidId, run);
  // One item per run: a retry after a lost reply resends the same item, which the room refuses (1.1.3) rather than counting twice.
  const unique = `raid-${run.id}`;
  const item = { unique, birth, match, mintedBy: signItemProvenance({ unique, birth }, walletMinter(wallet)) };
  const r = await client.sendOpWithRetry(origin, wallet, raidId, 'contribute', { item });
  if (r.ok) return;
  // `invalid` is also what a room answers to an item it already holds (a retry whose first send landed).
  if (r.error === 'invalid' && (await readRaid(raidId))?.hits.some((h) => h.unique === unique)) return;
  throw refused(r.error, 'your score');
}

/**
 * Send raid scores waiting on this phone: every finished raid run's score is
 * queued (src/storage/raids.ts) and leaves the queue once its raid has it, or
 * once the raid has closed. Anything else waits for the next try. Returns the
 * first failure, if any, for a screen that sent one run's score.
 */
export async function sendPendingRaidScores(wallet: Wallet, only: { raidId?: string; runId?: string } = {}): Promise<Error | null> {
  for (const p of await pendingRaidScores(only.raidId)) {
    if (only.runId && p.runId !== only.runId) continue;
    try {
      await sendRaidScore(wallet, p.raidId, { id: p.runId, score: p.score });
      await clearRaidScore(p.runId);
    } catch (err) {
      if (err instanceof RaidClosedError) await clearRaidScore(p.runId);
      return err instanceof Error ? err : new Error(String(err));
    }
  }
  return null;
}

/** Live updates for one raid: calls onChange on every change and reconnect. */
export const subscribeRaid = (id: string, onChange: () => void) => subscribeRoomById(id, onChange, 'raid');

