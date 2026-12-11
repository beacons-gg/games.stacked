/**
 * The card backup between two phones of one identity, against a real local Beacon server.
 *
 *   docker compose -f tools/beacon-local/compose.yaml up -d --wait
 *   BEACON_TEST_SERVER=http://localhost:3001 npm test
 *
 * Skipped when BEACON_TEST_SERVER is not set.
 */
import { createRecoveryPhrase, walletFromMnemonic } from '@beaconsgg/identity';
import { canonicalJson } from '@beaconsgg/protocol-types';
import { describe, expect, it, vi } from 'vitest';
import type { OwnedCard } from '@/storage/collection';

/** Each phone's storage. Switching phones also resets every module, so nothing in memory carries over (tests/backup-local.test.ts). */
let disk = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => disk.get(k) ?? null,
    setItem: async (k: string, v: string) => void disk.set(k, v),
    removeItem: async (k: string) => void disk.delete(k),
  },
}));

const SERVER = process.env.BEACON_TEST_SERVER;
if (SERVER && !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(SERVER)) throw new Error(`BEACON_TEST_SERVER must be local, not ${SERVER}`);
if (SERVER) process.env.EXPO_PUBLIC_BEACON_SERVERS = SERVER;

/** The saves written to the server (`appdata.put`), counted. */
let writes = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  if (new URL(String(input instanceof Request ? input.url : input)).pathname === '/appdata') writes++;
  return realFetch(input, init);
};

async function phone() {
  disk = new Map();
  vi.resetModules();
  return {
    sync: await import('@/backup/sync'),
    local: await import('@/backup/local'),
    beacon: await import('@/beacon/client'),
    collection: await import('@/storage/collection'),
    disk,
  };
}
type Phone = Awaited<ReturnType<typeof phone>>;

/** Run `fn` with this phone's storage in place. */
async function on<T>(p: Phone, fn: () => Promise<T>): Promise<T> {
  disk = p.disk;
  return fn();
}

const T = Date.parse('2026-12-11T10:00:00Z');
const card = (unique: string): OwnedCard => ({ unique, origin: 'device', rank: 7, suit: 'hearts', variant: 'foil', room: '', source: 'Daily pack', minter: '', acquiredAt: T });
const uniques = (cards: OwnedCard[]) => cards.map((c) => c.unique).sort();

describe.skipIf(!SERVER)('card backup against a live Beacon server', () => {
  // One recovery phrase, two phones: the same account, each with its own device key.
  const phrase = createRecoveryPhrase();
  const walletA = walletFromMnemonic(phrase);
  const walletB = walletFromMnemonic(phrase);
  let a: Phone;
  let b: Phone;

  it('backs up the first phone’s cards', async () => {
    b = await phone();
    a = await phone();
    const status = await on(a, async () => {
      await a.collection.addDeviceCards([card('pack-1'), card('pack-2')]);
      a.sync.startBackup(walletA);
      return a.sync.syncBackup({ onlyIfChanged: true }); // waits for the first sync, then finds nothing new
    });
    expect(status).toMatchObject({ state: 'saved', syncing: false });
    expect(status.savedAt).toBeGreaterThan(0);
  });

  it('restores them on a second, empty phone', async () => {
    const status = await on(b, async () => {
      b.sync.startBackup(walletB);
      return b.sync.syncBackup({ onlyIfChanged: true });
    });
    expect(status.state).toBe('saved');
    expect(uniques(await on(b, () => b.collection.loadDeviceCards()))).toEqual(['pack-1', 'pack-2']);
  });

  it('merges changes made apart, and a card dropped on one phone leaves the other', async () => {
    await on(b, () => b.collection.removeCard('pack-1'));
    await on(a, () => a.collection.addDeviceCards([card('pack-3')]));
    for (const p of [a, b, a]) expect((await on(p, () => p.sync.syncBackup())).state).toBe('saved');

    const [saveA, saveB] = [await on(a, () => a.local.readLocalSave()), await on(b, () => b.local.readLocalSave())];
    expect(canonicalJson(saveA)).toBe(canonicalJson(saveB));
    expect(uniques(await on(a, () => a.collection.loadDeviceCards()))).toEqual(['pack-2', 'pack-3']);
  });

  it('writes nothing when nothing changed', async () => {
    const before = writes;
    expect((await on(a, () => a.sync.syncBackup({ onlyIfChanged: true }))).state).toBe('saved');
    expect((await on(b, () => b.sync.syncBackup())).state).toBe('saved'); // a full sync too
    expect(writes).toBe(before);
  });

  it('is pending, not failing, when the server’s write limit is reached', async () => {
    // Hot saves: 3 writes in 3 minutes, for the save whichever phone writes it, and the tests above made 3.
    expect(writes).toBe(3);
    const { client } = await on(a, () => a.beacon.getBeacon());
    const sdk = vi.spyOn(client, 'syncAppData');
    await on(a, () => a.collection.addDeviceCards([card('pack-4')]));
    expect((await on(a, () => a.sync.syncBackup({ onlyIfChanged: true }))).state).toBe('pending');
    const r = await sdk.mock.results[0].value;
    expect(r).toMatchObject({ status: 'unsaved', servers: [{ ok: false, error: 'rateLimited' }] });
    expect(r.servers[0].retryAfterSec).toBeGreaterThan(0);
    expect(writes).toBe(3); // the server's last answer said when, so the SDK didn't send it
  });

  it('deletes the backups, and the other phone hears it was deleted', async () => {
    expect(await on(a, () => a.sync.deleteBackups(walletA))).toBe(true);
    expect((await on(b, () => b.sync.syncBackup())).state).toBe('deleted');
  });
});
