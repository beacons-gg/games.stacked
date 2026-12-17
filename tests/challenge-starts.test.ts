import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => mem.get(k) ?? null,
    setItem: async (k: string, v: string) => void mem.set(k, v),
    removeItem: async (k: string) => void mem.delete(k),
  },
}));

const { addChallengeStarts, startChallengeRun } = await import('@/storage/challenge-starts');
const { GREAT_SHUFFLE, runsLeftToday } = await import('@/world');

const now = new Date(2026, 11, 17, 12).getTime();

describe('challenge run starts', () => {
  beforeEach(() => mem.clear());

  it('lets only one of two runs started at once take the last run of the day', async () => {
    await addChallengeStarts([{ challengeId: GREAT_SHUFFLE.id, runId: 'a', at: now - 2000 }, { challengeId: GREAT_SHUFFLE.id, runId: 'b', at: now - 1000 }], now);
    const both = await Promise.all([startChallengeRun(GREAT_SHUFFLE, 'c', now), startChallengeRun(GREAT_SHUFFLE, 'd', now)]);
    expect(both.sort()).toEqual([false, true]);
    expect(runsLeftToday(GREAT_SHUFFLE, await addChallengeStarts([], now), now)).toBe(0);
  });

  it('forgets starts older than two days', async () => {
    await addChallengeStarts([{ challengeId: GREAT_SHUFFLE.id, runId: 'old', at: now - 3 * 86_400_000 }], now - 3 * 86_400_000);
    expect(await addChallengeStarts([], now)).toEqual([]);
  });
});
