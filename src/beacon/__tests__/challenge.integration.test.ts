/**
 * The app's challenge layer against a real Beacon server.
 *
 *   docker compose -f tools/beacon-local/compose.yaml up -d --wait
 *   BEACON_TEST_SERVER=http://localhost:3001 npm test
 *
 * Skipped when BEACON_TEST_SERVER is not set.
 */
import { createWallet, signItemProvenance, walletMinter } from '@beaconsgg/identity';
import { ulid } from 'ulid';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// AsyncStorage → in-memory for Node.
const mem = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => mem.get(k) ?? null,
    setItem: async (k: string, v: string) => void mem.set(k, v),
    removeItem: async (k: string) => void mem.delete(k),
  },
}));

const SERVER = process.env.BEACON_TEST_SERVER;
// This test places rooms; it only ever talks to a local server, whatever the shell's app config says.
if (SERVER && !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(SERVER)) {
  throw new Error(`BEACON_TEST_SERVER must be a local server, not ${SERVER}`);
}
if (SERVER) process.env.EXPO_PUBLIC_BEACON_SERVERS = SERVER;

describe.skipIf(!SERVER)('challenge layer against a live Beacon server', async () => {
  const { GREAT_SHUFFLE, contributionItem, roomId, summarizeChallenge } = await import('@/world');
  const { challengePlacement } = await import('../placement');
  const { getBeacon } = await import('../client');
  const ops = await import('../challenges');
  const { loadContributions, loadCollection, recordChallengeRun, saveContribution } = await import('@/storage/collection');

  // A small, fresh copy of The Great Shuffle for each test run, with a stretch tier.
  const def = {
    ...GREAT_SHUFFLE,
    id: `test-${ulid()}`,
    room: { host: new URL(SERVER ?? 'http://x').host, unique: ulid() },
    endsAt: new Date(Date.now() + 3600_000).toISOString(),
    rewards: [
      { ...GREAT_SHUFFLE.rewards[0], pool: 'tier1', goal: 1000, supply: 1 },
      { pool: 'tier2', goal: 2000, card: { kind: 'card' as const, rank: 13 as const, suit: 'hearts' as const, variant: 'holo' }, supply: 5 },
    ],
  };
  const alice = createWallet();
  const bob = createWallet();

  beforeAll(async () => {
    const { client, servers } = await getBeacon();
    const placed = await client.placeRoom(servers[0].origin, createWallet(), challengePlacement(def, createWallet()));
    expect(placed.ok).toBe(true);
  });

  it('contributes, survives a lost reply without double counting, and claims the last reward', async () => {
    await recordChallengeRun(def, { id: 'run-a', totalScore: 600 });
    // A double tap shares one send.
    const [sent, again] = await Promise.all([ops.sendContribution(def, alice, 'run-a'), ops.sendContribution(def, alice, 'run-a')]);
    expect(sent.status).toBe('confirmed');
    expect(again.item?.unique).toBe(sent.item?.unique);

    // Simulate a lost reply: the stored record still says "sending" with the same item.
    await saveContribution({ ...sent, status: 'sending' });
    const retried = await ops.sendContribution(def, alice, 'run-a');
    expect(retried.status).toBe('confirmed');

    let data = await ops.readChallengeRoom(def);
    expect(summarizeChallenge(def, data!.state, alice.account.did).total).toBe(600);
    expect(data!.state.contents).toHaveLength(1); // not appended twice

    // Before the goal: nothing to collect.
    expect(await ops.collectReward(def, alice)).toEqual([]);

    await recordChallengeRun(def, { id: 'run-b', totalScore: 500 });
    await ops.sendContribution(def, bob, 'run-b');
    data = await ops.readChallengeRoom(def);
    const progress = summarizeChallenge(def, data!.state, bob.account.did);
    expect(progress.goalReached).toBe(true);
    expect(progress.me?.canCollect).toBe(true);

    // Both race for the single reward: exactly one gets a verified Foil 7♥.
    const [ra, rb] = await Promise.all([ops.collectReward(def, alice), ops.collectReward(def, bob)]);
    expect(ra.length + rb.length).toBe(1);
    const winner = ra.length ? alice : bob;
    expect([...ra, ...rb][0]).toMatchObject({ rank: 7, suit: 'hearts', variant: 'foil' });

    // The stretch tier: once the total passes 2000, both contributors collect a Holo K♥ (one each).
    await recordChallengeRun(def, { id: 'run-e', totalScore: 950 });
    await ops.sendContribution(def, alice, 'run-e');
    const stretch = summarizeChallenge(def, (await ops.readChallengeRoom(def))!.state, alice.account.did);
    expect(stretch.allReached).toBe(true);
    expect(stretch.tiers[1].canCollect).toBe(true);
    const [sa, sb] = [await ops.collectReward(def, alice), await ops.collectReward(def, bob)];
    expect(sa.map((c) => c.variant)).toContain('holo');
    expect(sb.map((c) => c.variant)).toContain('holo');
    // A lost reply: the claim went through but its card isn't on this device, so claiming again finds it.
    mem.delete('stacked:collection');
    expect((await ops.collectReward(def, alice)).filter((c) => c.variant === 'holo')).toHaveLength(1); // still one each
    // With nothing new to win, the cards already here don't count as won again.
    expect(await ops.collectReward(def, alice)).toEqual([]);

    // A fresh device (empty local cache) rebuilds the collection from Beacon.
    mem.delete('stacked:collection');
    const synced = await ops.syncCollection(winner, [def]);
    expect(synced.map((c) => c.variant).sort()).toEqual(['foil', 'holo']);
    expect((await loadCollection()).length).toBe(2);
    expect((await loadContributions(def.id)).every((c) => c.status === 'confirmed')).toBe(true);
  });

  it('re-mints an unsent item from another identity, so it counts for the sender', async () => {
    const draft = await recordChallengeRun(def, { id: 'run-d', totalScore: 7 });
    // Minted and saved by bob, but the send never happened; then the player switched to alice.
    const unique = ulid();
    const birth = { kind: 'run-score' };
    await saveContribution({ ...draft, status: 'sending', nonce: ulid(), sentAt: Date.now(), item: { unique, birth, match: {}, mintedBy: signItemProvenance({ unique, birth }, walletMinter(bob)) } });
    const sent = await ops.sendContribution(def, alice, 'run-d');
    expect(sent.item?.mintedBy.id).toBe(alice.account.did);
    const data = await ops.readChallengeRoom(def);
    expect(data!.state.contents?.some((i) => i.unique === sent.item?.unique && i.owner === alice.account.did)).toBe(true);
  });

  it('keeps an upcoming challenge closed until it starts (server-enforced)', async () => {
    const later = { ...def, id: `test-${ulid()}`, room: { ...def.room, unique: ulid() }, startsAt: new Date(Date.now() + 600_000).toISOString() };
    const { client, servers } = await getBeacon();
    expect((await client.placeRoom(servers[0].origin, createWallet(), challengePlacement(later, createWallet()))).ok).toBe(true);
    expect(summarizeChallenge(later, (await ops.readChallengeRoom(later))!.state).upcoming).toBe(true);
    await recordChallengeRun(later, { id: 'run-early', totalScore: 10 });
    await expect(ops.sendContribution(later, alice, 'run-early')).rejects.toThrow(/hasn.t started|phase/);
  });

  it('refuses a run under the minimum score (server-enforced)', async () => {
    const strict = { ...def, id: `test-${ulid()}`, room: { ...def.room, unique: ulid() }, contribution: { ...def.contribution, minScore: 2500 } };
    const { client, servers } = await getBeacon();
    expect((await client.placeRoom(servers[0].origin, createWallet(), challengePlacement(strict, createWallet()))).ok).toBe(true);
    // The app won't send it…
    await recordChallengeRun(strict, { id: 'run-low', totalScore: 2499 });
    await expect(ops.sendContribution(strict, alice, 'run-low')).rejects.toThrow(/under 2,500/);
    // …and the room refuses it from any client.
    const unique = ulid();
    const { birth, match } = contributionItem(strict, { id: 'run-low', totalScore: 2499 });
    const item = { unique, birth, match, mintedBy: signItemProvenance({ unique, birth }, walletMinter(alice)) };
    const raw = await client.sendOp(servers[0].origin, alice, roomId(strict.room), 'contribute', { item }, ulid());
    expect(raw).toMatchObject({ ok: false, error: 'denied' });
    expect((await ops.readChallengeRoom(strict))!.state.contents ?? []).toHaveLength(0);
    await recordChallengeRun(strict, { id: 'run-ok', totalScore: 2500 });
    expect((await ops.sendContribution(strict, alice, 'run-ok')).status).toBe('confirmed');
  });

  it('delivers live updates', async () => {
    let changes = 0;
    const stop = await ops.subscribeChallenge(def, () => changes++);
    await new Promise((r) => setTimeout(r, 400));
    await recordChallengeRun(def, { id: 'run-c', totalScore: 10 });
    await ops.sendContribution(def, alice, 'run-c');
    for (let i = 0; i < 30 && changes === 0; i++) await new Promise((r) => setTimeout(r, 100));
    stop();
    expect(changes).toBeGreaterThan(0);
  });
});
