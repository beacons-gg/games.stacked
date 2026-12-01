import { createWallet, signItemProvenance, walletMinter } from '@beaconsgg/identity';
import type { Room } from '@beaconsgg/protocol-types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => mem.get(k) ?? null,
    setItem: async (k: string, v: string) => void mem.set(k, v),
    removeItem: async (k: string) => void mem.delete(k),
  },
}));

const { createRun, playHand, DEFAULT_GAME_DATA: data } = await import('@/game');
const world = await import('@/world');
const { houseRule, raidPolicy, raidRun, raidScoreItem, raidTarget, summarizeRaid, canJoin, HOUSE_RULES, RAID_PARTY_MAX } = world;
const store = await import('@/storage/raids');
const { loadDeviceCards } = await import('@/storage/collection');

const T0 = Date.parse('2026-11-30T10:00:00Z');
const ID = '01RAIDTESTROOM@localhost:3001';

function hit(wallet: ReturnType<typeof createWallet>, run: string, score: number, raid = ID) {
  const { birth } = raidScoreItem(raid, { id: run, score });
  const unique = `raid-${run}`;
  return { unique, birth, match: { class: 'raid-score' }, mintedBy: signItemProvenance({ unique, birth }, walletMinter(wallet)) };
}
function room(contents: unknown[], placedAtMs = T0, policy = raidPolicy()): Room {
  return { id: ID, type: 'raid', location: { lat: 52, lng: 4 }, policy, state: { contents, placedAt: placedAtMs / 1000 }, version: 1 } as unknown as Room;
}

describe('a raid run (score attack)', () => {
  it('plays every hand and finishes when they run out, with no round target', () => {
    const { seed, challenge } = raidRun(ID, 1);
    let run = createRun(data, seed, 0, { challenge });
    expect(run.upgrades).toEqual([houseRule(ID)]);
    for (let i = 0; i < data.rules.playsPerRound; i++) {
      expect(run.phase).toBe('playing');
      run = playHand(data, run, run.hand.slice(0, 5).map((c) => c.id), 0).run;
    }
    expect(run.phase).toBe('won');
    expect(run.roundScore).toBeGreaterThan(0);
  });

  it('deals the same cards to everyone on the same attempt, and new cards on the next', () => {
    const a = createRun(data, raidRun(ID, 1).seed, 0, { challenge: raidRun(ID, 1).challenge });
    const b = createRun(data, raidRun(ID, 1).seed, 5, { challenge: raidRun(ID, 1).challenge });
    const c = createRun(data, raidRun(ID, 2).seed, 0, { challenge: raidRun(ID, 2).challenge });
    expect(b.hand).toEqual(a.hand);
    expect(c.hand).not.toEqual(a.hand);
  });
});

describe('raid rules', () => {
  it('picks a House rule from the list, the same for everyone', () => {
    expect(HOUSE_RULES).toContain(houseRule(ID) as never);
    expect(houseRule(ID)).toBe(houseRule(ID));
    const rules = new Set(Array.from({ length: 60 }, (_, i) => houseRule(`R${i}@x`)));
    expect(rules.size).toBeGreaterThan(6);
  });

  it('sets a target that grows with the party, but less than a player adds', () => {
    expect(raidTarget(1)).toBe(1950);
    for (let n = 2; n <= RAID_PARTY_MAX; n++) expect(raidTarget(n) - raidTarget(n - 1)).toBeLessThan((raidTarget(1) / 3) * 2);
    expect(raidTarget(6)).toBe(6850);
  });
});

describe('reading a raid', () => {
  const alex = createWallet();
  const jen = createWallet();

  it('adds up signed scores by player, in the order they joined', () => {
    const v = summarizeRaid(room([hit(alex, 'a1', 600), hit(jen, 'j1', 500), hit(alex, 'a2', 400)]), T0 + 60_000)!;
    expect(v.open).toBe(true);
    expect(v.total).toBe(1500);
    expect(v.party.map((p) => [p.did, p.total, p.runs])).toEqual([
      [alex.account.did, 1000, 2],
      [jen.account.did, 500, 1],
    ]);
    expect(v.target).toBe(raidTarget(2));
    expect(v.beaten).toBeNull();
  });

  it('leaves out unsigned, forged and repeated scores', () => {
    const forged = { ...hit(alex, 'f', 9999), mintedBy: { id: jen.account.did, sig: hit(alex, 'f', 9999).mintedBy.sig } };
    const v = summarizeRaid(room([hit(alex, 'a1', 600), hit(alex, 'a1', 600), { unique: 'x', birth: { kind: 'raid-score', score: 5000 } }, forged]), T0)!;
    expect(v.total).toBe(600);
    expect(v.hits).toHaveLength(1);
  });

  it('doesn’t count scores signed for another raid (copied in from elsewhere)', () => {
    const v = summarizeRaid(room([hit(alex, 'a1', 600), hit(jen, 'old', 5000, 'OTHER@localhost:3001')]), T0)!;
    expect(v.total).toBe(600);
    expect(v.party).toHaveLength(1);
  });

  it('is beaten when the total reaches the target for the party at that moment', () => {
    // Alone, alex needs 1,950; jen joins after, which would raise the bar, but it was already beaten.
    const v = summarizeRaid(room([hit(alex, 'a1', 1000), hit(alex, 'a2', 1000), hit(jen, 'j1', 10)]), T0)!;
    expect(v.beaten).toEqual({ party: 1 });
    expect(v.total).toBeLessThan(v.target);
  });

  it('takes scores for 20 minutes, and its policy closes the room an hour after that', () => {
    const r = room([]);
    expect(summarizeRaid(r, T0 + 19 * 60_000)!.open).toBe(true);
    expect(summarizeRaid(r, T0 + 21 * 60_000)!.open).toBe(false);
    expect(raidPolicy()).toMatchObject({ onEmpty: 'close', claimTtl: '3600s' });
    // A raid's own length comes from its policy.
    expect(summarizeRaid(room([], T0, raidPolicy(60, 120)), T0 + 61_000)!.open).toBe(false);
  });

  it('lets party members keep playing when the party is full, but no one new', () => {
    const party = Array.from({ length: RAID_PARTY_MAX }, () => createWallet());
    const v = summarizeRaid(room(party.map((w, i) => hit(w, `p${i}`, 10))), T0)!;
    expect(v.full).toBe(true);
    expect(canJoin(v, party[0].account.did)).toBe(true);
    expect(canJoin(v, createWallet().account.did)).toBe(false);
  });
});

describe('raid passes and rewards on the phone', () => {
  beforeEach(() => {
    mem.clear();
    store.resetRaidsCache();
  });

  it('earns a pass every third win, and a used pass is gone', async () => {
    expect(await store.recordWinForPass()).toBe(false);
    expect(await store.recordWinForPass()).toBe(false);
    expect(await store.recordWinForPass()).toBe(true);
    expect(await store.loadRaids()).toMatchObject({ wins: 0, passes: 1 });
    await store.spendPass('R1@x');
    expect(await store.loadRaids()).toMatchObject({ passes: 0 });
    await expect(store.spendPass('R2@x')).rejects.toThrow(/No raid pass/);
  });

  it('holds at most three passes; wins past that wait for a free slot', async () => {
    for (let i = 0; i < 9; i++) await store.recordWinForPass();
    expect(await store.loadRaids()).toMatchObject({ passes: 3, wins: 0 });
    await store.recordWinForPass();
    expect(await store.loadRaids()).toMatchObject({ passes: 3, wins: 1 });
    await store.recordWinForPass();
    await store.recordWinForPass();
    await store.recordWinForPass();
    expect(await store.loadRaids()).toMatchObject({ passes: 3, wins: 3 });
    await store.spendPass('R1@x'); // the waiting pass takes the freed slot
    expect(await store.loadRaids()).toMatchObject({ passes: 3, wins: 0 });
  });

  it('numbers each raid run in a raid', async () => {
    expect(await store.nextAttempt('R1@x')).toBe(1);
    expect(await store.nextAttempt('R1@x')).toBe(2);
    expect(await store.nextAttempt('R2@x')).toBe(1);
    expect(await store.joinedRaids()).toEqual(['R1@x', 'R2@x']);
  });

  it('gives everyone in a beaten raid the same card, once, and nothing to players who didn’t score', async () => {
    const alex = createWallet();
    const v = summarizeRaid(room([hit(alex, 'a1', 2000)]), T0)!;
    const card = store.raidReward(v)!;
    expect(card.back).toBe('back-sanjuan');
    expect(store.raidReward(v)).toMatchObject({ rank: card.rank, suit: card.suit, variant: card.variant, back: card.back });
    expect(await store.claimRaidReward(v, createWallet().account.did)).toBeNull();
    expect((await store.claimRaidReward(v, alex.account.did))?.unique).toBe(`raid:${ID}`);
    expect(await store.claimRaidReward(v, alex.account.did)).toBeNull();
    expect((await loadDeviceCards()).filter((c) => c.unique.startsWith('raid:'))).toHaveLength(1);
    expect(store.raidReward({ id: ID, beaten: null })).toBeNull();
  });
});
