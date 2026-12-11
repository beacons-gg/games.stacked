import type { AppDataBase, AppDataStore, AppDataSyncResult } from '@beaconsgg/client-sdk';
import type { Wallet } from '@beaconsgg/identity';
import { getBeacon } from '@/beacon/client';
import { sessionExpiring } from '@/beacon/session';
import { fetchOwnProfile, heldProfile, OWN_KEY, publishBackupServers, STORE_KEY } from '@/beacon/profiles';
import { readJson, remove, serialQueue, subscribeWrites, textStore, writeJsonStrict } from '@/storage/kv';
import { WORLD_CONFIG } from '@/world/config';
import { mergeIntoLocal, readLocalSave } from './local';
import { mergeSaves, same } from './merge';
import { NewerSaveError, SAVE_NAME, saveCodec, type SaveV1 } from './save';
import { backupEntries, CHOICE_KEY, defaultBackupServers, loadBackupChoice, profileBackupServers, resolveBackupServers, saveBackupChoice } from './servers';

/**
 * Backing the player's cards up with Beacon app data (doc/beacon.md, "Backup").
 * One save, `main`, kept on the servers the player's profile names for
 * STACKED. The SDK encrypts it on the phone, so no server can read it.
 *
 * It syncs when the identity is ready, 3 minutes after a change, and when the
 * app goes to the background. A sync with nothing new writes nothing. The
 * Arcade never waits on any of it.
 */

/**
 * What the last sync left: the save as the servers have it, and the SDK's base
 * for it. Stored together, in one write, as the SDK asks.
 */
interface Synced {
  did: string;
  base: AppDataBase | null;
  data: SaveV1 | null;
  /** When a server last took this phone's save. */
  savedAt: number | null;
}

const STATE_KEY = 'backup';

/**
 * - `off`: the player turned backup off.
 * - `unavailable`: no server we know keeps backups.
 * - `waiting`: nothing worth keeping yet, or not synced yet.
 * - `saved`: a server holds everything (`savedAt`).
 * - `pending`: not on a server yet (offline, or a server refused); tried again later.
 * - `deleted`: the backup was deleted on another device.
 * - `revoked`: the only backup is from a device the player removed.
 * - `unreadable`: a backup from a removed device can't be read, and is in the way.
 * - `unknown`: nothing here, and a server that may have the backup didn't answer.
 * - `newer`: a newer STACKED wrote the backup.
 */
export type BackupState = 'off' | 'unavailable' | 'waiting' | 'saved' | 'pending' | 'deleted' | 'revoked' | 'unreadable' | 'unknown' | 'newer';

export interface BackupStatus {
  state: BackupState;
  savedAt: number | null;
  syncing: boolean;
}

let status: BackupStatus = { state: 'waiting', savedAt: null, syncing: false };
const statusListeners = new Set<() => void>();

export const getBackupStatus = () => status;

/** Backup is on, as far as this phone knows. */
export const backingUp = () => status.state !== 'off' && status.state !== 'unavailable';

export function subscribeBackupStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

function setStatus(change: Partial<BackupStatus>) {
  status = { ...status, ...change };
  statusListeners.forEach((l) => l());
}

/** The SDK's records for this install (its id, the number of its last write): AsyncStorage, so deleting the identity wipes them too. */
const sdkStore: AppDataStore = textStore('appdata:');


/** The first backup waits for something worth keeping, so a silent identity puts nothing on a server. */
const worthKeeping = (s: SaveV1) => Object.keys(s.held.cards).length > 0 || Object.keys(s.ledger).length > 0;

async function loadSynced(did: string): Promise<Synced> {
  const s = await readJson<Synced | null>(STATE_KEY, null);
  // Another identity's: the cards on this phone join the one switched to, as a new save.
  return s?.did === did ? s : { did, base: null, data: null, savedAt: null };
}

/** An answer the player gave, for the sync that follows it. */
interface Answer {
  local?: SaveV1;
  base?: AppDataBase | null;
  skipUnreadable?: boolean;
}

/** The only backup is a removed device's: held until the player says whether it's theirs. */
let revoked: { data: SaveV1; base: AppDataBase | null } | null = null;
let wallet: Wallet | null = null;
/** While the identity is being deleted: nothing syncs, so no save comes back. */
let paused = false;
const syncs = serialQueue();

/**
 * Sync the backup now. `onlyIfChanged`: skip it when this phone holds nothing
 * the servers don't (for a change noticed, not for catching up with another
 * device). Never throws.
 */
export function syncBackup(options: { onlyIfChanged?: boolean; answer?: Answer } = {}): Promise<BackupStatus> {
  return syncs(() =>
    runSync(options).catch((err: unknown) => {
      // Offline, or a server refused: tried again later. Anything else shows in the logs too.
      console.warn('Backup sync failed', err);
      setStatus({ state: 'pending' });
      syncIn(RETRY_MS, false);
    }),
  ).then(() => {
    setStatus({ syncing: false });
    return status;
  });
}

async function runSync({ onlyIfChanged = false, answer }: { onlyIfChanged?: boolean; answer?: Answer }): Promise<void> {
  const w = wallet;
  if (!w || paused || sessionExpiring(w) || (onlyIfChanged && !dirty)) return;
  dirty = false;
  const did = w.account.did;

  const [synced, phone] = await Promise.all([loadSynced(did), readLocalSave()]);
  // Joined with the last save synced, so a store write that failed halfway can't look like a deletion.
  const local = synced.data ? mergeSaves(phone, synced.data) : phone;
  const keep = !!synced.base || worthKeeping(local) || !!answer;
  if (onlyIfChanged && (!keep || (synced.base && same(local, synced.data)))) return;

  const { client, servers: world } = await getBeacon();

  const choice = await loadBackupChoice(did);
  // Until a list is published, start from the newest profile: another device may have chosen.
  const held = choice?.published ? await heldProfile(did) : await fetchOwnProfile(did);
  const defaults = defaultBackupServers(world);
  const chosen = resolveBackupServers(choice, profileBackupServers(w, held), defaults);
  if (!chosen.publish && (!choice || !same(choice.servers, chosen.servers))) await saveBackupChoice({ did, servers: chosen.servers, published: true });
  if (chosen.servers.length === 0) {
    if (chosen.publish && !(await publishChoice(w, chosen.servers))) syncIn(RETRY_MS, false);
    setStatus({ state: defaults.length ? 'off' : 'unavailable' });
    return;
  }

  if (keep && chosen.publish) {
    // Noted before the first write, so deleting the identity knows where the backup went even if the profile didn't take it.
    if (!choice) await saveBackupChoice({ did, servers: chosen.servers, published: false });
    await publishChoice(w, chosen.servers);
  }

  setStatus({ syncing: true });
  const r = await client.syncAppData<SaveV1>({
    servers: backupEntries(world, chosen.servers),
    wallet: w,
    name: SAVE_NAME,
    local: answer?.local ?? (keep ? local : null),
    base: answer && 'base' in answer ? (answer.base ?? null) : synced.base,
    // Nothing is taken from a removed device's save: it may be a thief's.
    merge: ({ local: mine, remote, writerRevoked }) => (writerRevoked ? mine : mergeSaves(mine, remote)),
    codec: saveCodec,
    store: sdkStore,
    profile: held,
    skipUnreadable: answer?.skipUnreadable,
  }).catch((err: unknown) => {
    if (err instanceof NewerSaveError) return null;
    throw err;
  });
  if (!r) {
    setStatus({ state: 'newer' });
    return;
  }
  revoked = null;
  // The player changed the list on another device: take it over.
  if (r.listed && !same(r.listed, chosen.servers)) await saveBackupChoice({ did, servers: r.listed, published: true });
  await settle(r, synced, phone);
}

async function settle(r: AppDataSyncResult<SaveV1>, synced: Synced, phone: SaveV1): Promise<void> {
  switch (r.status) {
    case 'synced':
    case 'partial':
    case 'unsaved': {
      if (r.status === 'unsaved' && r.writerRevoked && r.data) {
        revoked = { data: r.data, base: r.base };
        setStatus({ state: 'revoked' });
        return;
      }
      // Into the stores first, then what was synced: if a store write fails, the next sync still holds everything.
      if (r.data && !same(r.data, phone)) await mergeIntoLocal(r.data);
      const savedAt = r.status === 'unsaved' ? synced.savedAt : Date.now();
      await writeJsonStrict(STATE_KEY, { did: synced.did, base: r.base, data: r.data, savedAt } satisfies Synced);
      setStatus({ state: r.status === 'unsaved' ? 'pending' : 'saved', savedAt });
      if (r.status !== 'synced') retryLater(r);
      return;
    }
    case 'empty':
      setStatus({ state: 'waiting' });
      return;
    case 'unknown':
      setStatus({ state: 'unknown' });
      retryLater(r);
      return;
    case 'unreadable':
      setStatus({ state: r.writerRevoked ? 'unreadable' : 'pending' });
      if (!r.writerRevoked) retryLater(r);
      return;
    case 'deleted':
    case 'newer':
      setStatus({ state: r.status });
      return;
    case 'unlinked':
      setStatus({ state: 'pending' });
      retryLater(r);
      return;
  }
}

/** True when the profile now names `servers`. */
async function publishChoice(w: Wallet, servers: string[]): Promise<boolean> {
  const r = await publishBackupServers(w, servers).catch(() => null);
  if (!r || r.status === 'failed') return false;
  await saveBackupChoice({ did: w.account.did, servers, published: true });
  return true;
}

// ── The player's answers ──────────────────────────────────────────────────

/** Turn backup on (the default servers) or off, here and on the player's other devices. */
export async function setBackupOn(on: boolean): Promise<BackupStatus> {
  if (!wallet) return status;
  const { servers: world } = await getBeacon();
  await saveBackupChoice({ did: wallet.account.did, servers: on ? defaultBackupServers(world) : [], published: false });
  return syncBackup();
}

/**
 * - `use-revoked`: the removed device's backup is the player's: keep it.
 * - `start-fresh`: it isn't: back up this phone's cards in its place.
 * - `back-up-again`: after a deletion on another device, back this phone's cards up again.
 * - `skip-unreadable`: go on without a removed device's backup that can't be read.
 */
export type BackupAnswer = 'use-revoked' | 'start-fresh' | 'back-up-again' | 'skip-unreadable';

export async function answerBackup(answer: BackupAnswer): Promise<BackupStatus> {
  // The save asked about, as it was asked: a sync meanwhile may clear it.
  const asked = revoked;
  switch (answer) {
    case 'use-revoked':
      return asked ? syncBackup({ answer: { local: asked.data, base: asked.base } }) : status;
    case 'start-fresh':
      return asked ? syncBackup({ answer: { local: await readLocalSave(), base: asked.base } }) : status;
    case 'back-up-again':
      return syncBackup({ answer: { base: null } });
    case 'skip-unreadable':
      return syncBackup({ answer: { skipUnreadable: true } });
  }
}

/**
 * Delete STACKED's saves on every server that may hold them (the ones the
 * profile and this phone know), for deleting the identity. Nothing syncs from
 * then on, until resumeBackup. True when every server deleted them.
 */
export function deleteBackups(w: Wallet): Promise<boolean> {
  paused = true;
  return syncs(async () => {
    const did = w.account.did;
    const { client, servers: world } = await getBeacon();
    const [choice, held] = await Promise.all([loadBackupChoice(did), heldProfile(did)]);
    const origins = [...new Set([...(profileBackupServers(w, held) ?? []), ...(choice?.servers ?? [])])];
    if (origins.length === 0) return true;
    const r = await client.deleteAllAppData({ servers: backupEntries(world, origins), wallet: w, game: WORLD_CONFIG.game });
    // This phone deleted it: if the identity stays after all, its next sync backs up again rather than finding it deleted.
    if (r.ok) await remove(STATE_KEY);
    return r.ok;
  });
}

/** The identity wasn't deleted after all: back up again. */
export function resumeBackup(): void {
  paused = false;
}

// ── When it syncs ─────────────────────────────────────────────────────────

const AFTER_CHANGE_MS = 3 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
/** Records that change without the player changing anything a backup keeps. */
const NOT_KEPT = new Set([STATE_KEY, CHOICE_KEY, STORE_KEY, OWN_KEY]);

let timer: ReturnType<typeof setTimeout> | null = null;
let timerAt = Infinity;
let timerOnlyIfChanged = true;
let watching = false;
/** Something was written since the last sync started: a sync for a change has something to look at. */
let dirty = true;

/** Sync in `ms`, unless one is due sooner. A full sync asked for (a retry) stays full. */
function syncIn(ms: number, onlyIfChanged: boolean) {
  const at = Date.now() + ms;
  if (timer) clearTimeout(timer);
  timerAt = Math.min(at, timerAt);
  timerOnlyIfChanged &&= onlyIfChanged;
  const only = timerOnlyIfChanged;
  timer = setTimeout(() => {
    timer = null;
    timerAt = Infinity;
    timerOnlyIfChanged = true;
    syncBackup({ onlyIfChanged: only });
  }, timerAt - Date.now());
}

function retryLater(r: AppDataSyncResult<SaveV1>) {
  const wait = Math.max(0, ...r.servers.map((s) => s.retryAfterSec ?? 0)) * 1000;
  syncIn(Math.max(wait, RETRY_MS), false);
}

/**
 * The identity to back up, once it's ready (null: none, or locked). Syncs now,
 * and from then on 3 minutes after a change. (The app also syncs when it goes to the background.)
 */
export function startBackup(w: Wallet | null): void {
  wallet = w;
  if (!w) return;
  syncBackup();
  if (watching) return;
  watching = true;
  subscribeWrites((key) => {
    if (NOT_KEPT.has(key)) return;
    dirty = true;
    syncIn(AFTER_CHANGE_MS, true);
  });
}
