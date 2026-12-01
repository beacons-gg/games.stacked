import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => mem.get(k) ?? null,
    setItem: async (k: string, v: string) => void mem.set(k, v),
    removeItem: async (k: string) => void mem.delete(k),
  },
}));

const { openTodaysPack, todaysPack, PACK_COOLDOWN_MS } = await import('@/storage/daily');
const { loadDeviceCards, loadAllCards } = await import('@/storage/collection');
const DAY = Date.parse('2026-11-25T10:00:00Z');

describe('daily pack on the device', () => {
  beforeEach(() => mem.clear());

  it('opens once; opening again adds nothing', async () => {
    expect((await todaysPack(DAY)).claimed).toBe(false);
    const opened = await openTodaysPack(DAY);
    expect(opened.claimed).toBe(true);
    expect(opened.readyAt).toBe(DAY + PACK_COOLDOWN_MS);
    await openTodaysPack(DAY + 60_000); // a double tap, or reopening the screen
    const cards = await loadDeviceCards();
    expect(cards).toHaveLength(3);
    expect(cards.every((c) => c.origin === 'device')).toBe(true);
    expect((await todaysPack(DAY + 3_600_000)).claimed).toBe(true);
  });

  it('the next pack is ready 23 hours after opening, not at midnight', async () => {
    const before = await todaysPack(DAY);
    const after = await openTodaysPack(DAY);
    expect(after.cards).toEqual(before.cards);
    // Past midnight UTC, but under 23 hours: still the same pack, opened.
    const midnight = Date.parse('2026-11-26T00:30:00Z');
    expect((await todaysPack(midnight)).claimed).toBe(true);
    expect((await todaysPack(DAY + PACK_COOLDOWN_MS - 1)).claimed).toBe(true);
    const next = await todaysPack(DAY + PACK_COOLDOWN_MS);
    expect(next.claimed).toBe(false);
    expect(next.cards).not.toEqual(before.cards);
    await openTodaysPack(DAY + PACK_COOLDOWN_MS);
    expect(await loadDeviceCards()).toHaveLength(6);
    // Waiting longer (a later pack time) is fine: ready again 23 hours after that.
    const late = DAY + PACK_COOLDOWN_MS + 30 * 3_600_000;
    expect((await openTodaysPack(late)).readyAt).toBe(late + PACK_COOLDOWN_MS);
    expect(new Set((await loadDeviceCards()).map((c) => c.unique)).size).toBe(9);
  });

  it('a pack opened on an older build (one per UTC day) counts from that midnight', async () => {
    mem.set('stacked:daily-pack', JSON.stringify({ period: '2026-11-25' }));
    expect((await todaysPack(DAY)).claimed).toBe(true);
    expect((await todaysPack(Date.parse('2026-11-25T23:00:00Z'))).claimed).toBe(false);
  });

  it('device cards join World cards in the collection, and survive an identity change', async () => {
    mem.set('stacked:collection', JSON.stringify([{ unique: 'w1', rank: 7, suit: 'hearts', variant: 'foil', room: 'r', source: 'x', minter: 'm', acquiredAt: 1 }]));
    await openTodaysPack(DAY);
    expect(await loadAllCards()).toHaveLength(4);
    mem.set('stacked:collection', '[]'); // another identity's World cards
    expect(await loadAllCards()).toHaveLength(3);
  });
});

describe('objective rewards on the device', async () => {
  const { recordProgress, loadBoard, claimReward } = await import('@/storage/progress');
  const { createRun, DEFAULT_GAME_DATA: data } = await import('@/game');
  beforeEach(() => mem.clear());

  it('a finished achievement pays its reward once', async () => {
    const run = createRun(data, 'x', 0);
    const done = await recordProgress({ type: 'run_end', run: { ...run, phase: 'lost' } }, DAY);
    expect(done.map((d) => d.id)).toContain('first-run');
    const board = await loadBoard(DAY);
    expect(board.achievements.find((e) => e.def.id === 'first-run')?.progress).toMatchObject({ done: true, claimed: false });
    const first = await claimReward('first-run', DAY);
    expect(first).toHaveLength(1);
    expect(await claimReward('first-run', DAY)).toEqual([]);
    expect((await loadDeviceCards()).filter((c) => c.source === 'First Run')).toHaveLength(1);
  });

  it('switching to local days keeps today’s goals and progress until local midnight', async () => {
    const { utcPeriod, nextDailyReset } = await import('@/collection/packs');
    const legacy = { daily: { period: utcPeriod(DAY), ids: ['pair-up', 'full-house', 'face-off'], progress: { 'pair-up': { count: 1, done: true, claimed: false } } }, achievements: {} };
    mem.set('stacked:objectives', JSON.stringify(legacy));
    const kept = await loadBoard(DAY);
    expect(kept.daily.map((e) => e.def.id)).toEqual(['pair-up', 'full-house', 'face-off']);
    expect(kept.daily[0].progress.done).toBe(true);
    expect(await claimReward('pair-up', DAY)).toHaveLength(1);
    // The next local day picks fresh goals.
    const tomorrow = await loadBoard(nextDailyReset(DAY) + 1000);
    expect(tomorrow.period).not.toBe(kept.period);
    expect(tomorrow.daily.every((e) => !e.progress.done)).toBe(true);
  });

  it('a stale UTC day is replaced by today’s local goals', async () => {
    mem.set('stacked:objectives', JSON.stringify({ daily: { period: '2020-01-01', ids: ['pair-up'], progress: {} }, achievements: {} }));
    const board = await loadBoard(DAY);
    expect(board.daily).toHaveLength(3);
  });

  it('nothing to claim before it is done', async () => {
    expect(await claimReward('ten-runs', DAY)).toEqual([]);
  });
});
