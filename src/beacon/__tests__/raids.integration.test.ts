/**
 * Raids against a real Beacon server (doc/raids.md).
 *
 *   docker compose -f tools/beacon-local/compose.yaml up -d --wait
 *   BEACON_TEST_SERVER=http://localhost:3001 npm test
 *
 * Skipped when BEACON_TEST_SERVER is not set.
 */
import { createWallet } from '@beaconsgg/identity';
import { describe, expect, it, vi } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => mem.get(k) ?? null,
    setItem: async (k: string, v: string) => void mem.set(k, v),
    removeItem: async (k: string) => void mem.delete(k),
  },
}));

const SERVER = process.env.BEACON_TEST_SERVER;
if (SERVER && !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(SERVER)) throw new Error(`BEACON_TEST_SERVER must be local, not ${SERVER}`);
if (SERVER) process.env.EXPO_PUBLIC_BEACON_SERVERS = SERVER;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!SERVER)('raids against a live Beacon server', async () => {
  const raids = await import('../raids');
  const { raidPolicy, raidTarget, RAID_PARTY_MAX, HOUSE_RULES } = await import('@/world');

  // Somewhere quiet, so other runs' raids don't share the cell.
  const spot = () => ({ lat: 51.9 + Math.random() * 0.05, lng: 5.1 + Math.random() * 0.05 });

  it('starts, is found nearby, takes repeat scores, beats the House and caps the party', async () => {
    const starter = createWallet();
    const where = spot();
    const id = await raids.startRaid(starter, where);

    const near = await raids.discoverRaids(where, 2000);
    const found = near.find((r) => r.id === id)!;
    expect(found).toBeTruthy();
    expect(found.open).toBe(true);
    expect(HOUSE_RULES).toContain(found.houseRule as never);
    expect(found.endsAt - found.startedAt).toBe(20 * 60 * 1000);

    // One player alone, three runs: repeat runs all count.
    await raids.sendRaidScore(starter, id, { id: 'run-1', score: 700 });
    await raids.sendRaidScore(starter, id, { id: 'run-1', score: 700 }); // a retry after a lost reply
    await raids.sendRaidScore(starter, id, { id: 'run-2', score: 650 });
    let view = (await raids.readRaid(id))!;
    expect(view.hits).toHaveLength(2);
    expect(view.party).toEqual([{ did: starter.account.did, total: 1350, runs: 2 }]);
    expect(view.beaten).toBeNull();
    await raids.sendRaidScore(starter, id, { id: 'run-3', score: raidTarget(1) - 1350 });
    view = (await raids.readRaid(id))!;
    expect(view.beaten).toEqual({ party: 1 });

    // The party fills up at six players; a seventh is refused, but a member can keep going.
    const others = Array.from({ length: RAID_PARTY_MAX - 1 }, () => createWallet());
    for (const [i, w] of others.entries()) await raids.sendRaidScore(w, id, { id: `p${i}`, score: 100 });
    await expect(raids.sendRaidScore(createWallet(), id, { id: 'late', score: 100 })).rejects.toThrow(/full/);
    await raids.sendRaidScore(others[0], id, { id: 'p0-again', score: 100 });
    view = (await raids.readRaid(id))!;
    expect(view.party).toHaveLength(RAID_PARTY_MAX);
    expect(view.full).toBe(true);
    expect(view.party[1].runs).toBe(2);
  });

  it('closes scoring when time is up, stays readable for the results, then closes', async () => {
    const starter = createWallet();
    const id = await raids.startRaid(starter, spot(), raidPolicy(3, 4));
    await raids.sendRaidScore(starter, id, { id: 'early', score: 400 });
    await sleep(4000);
    await expect(raids.sendRaidScore(starter, id, { id: 'late', score: 400 })).rejects.toThrow(raids.RaidClosedError);
    const view = (await raids.readRaid(id))!;
    expect(view.open).toBe(false);
    expect(view.total).toBe(400);
    await sleep(5000);
    expect(await raids.readRaid(id)).toBeNull();
  }, 30_000);
});
