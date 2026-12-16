import { describe, expect, it } from 'vitest';
import { createRun, DEFAULT_GAME_DATA } from '@/game';
import {
  challengePolicy,
  challengeRunOptions,
  GREAT_SHUFFLE,
  HIGH_ROLLERS,
  roomStarts,
  runStartedAt,
  runsLeftToday,
  scoreCounts,
  type ChallengeStart,
} from '..';

const at = (h: number, m = 0, day = 17) => new Date(2026, 11, day, h, m).getTime();
const start = (runId: string, when: number, challengeId = GREAT_SHUFFLE.id): ChallengeStart => ({ challengeId, runId, at: when });

describe('challenge runs a day', () => {
  it('reads when a run started from its id, dashes in the seed and all', () => {
    const { seed, options } = challengeRunOptions(GREAT_SHUFFLE);
    const run = createRun(DEFAULT_GAME_DATA, seed, at(9, 30), options);
    expect(run.id.startsWith('GREAT-SHUFFLE-2-')).toBe(true);
    expect(runStartedAt(run.id)).toBe(at(9, 30));
    expect(runStartedAt('run-a')).toBeNull();
  });

  it('counts this challenge’s runs started today, each once', () => {
    const starts = [
      start('a', at(8)),
      start('a', at(8)), // the same run again (from the room and this device)
      start('b', at(12)),
      start('c', at(23, 50, 16)), // yesterday
      start('d', at(10), HIGH_ROLLERS.id), // another challenge
    ];
    expect(runsLeftToday(GREAT_SHUFFLE, starts, at(13))).toBe(1);
    expect(runsLeftToday(GREAT_SHUFFLE, [...starts, start('e', at(13))], at(14))).toBe(0);
    expect(runsLeftToday(GREAT_SHUFFLE, [...starts, start('e', at(13)), start('f', at(13))], at(14))).toBe(0);
    // A new day, three new runs.
    expect(runsLeftToday(GREAT_SHUFFLE, starts, at(0, 1, 18))).toBe(3);
  });

  it('has no limit without runsPerDay', () => {
    const open = { ...GREAT_SHUFFLE, contribution: { ...GREAT_SHUFFLE.contribution, runsPerDay: undefined } };
    expect(runsLeftToday(open, [start('a', at(8))], at(9))).toBeNull();
  });

  it('takes the player’s own runs from the room', () => {
    const item = (owner: string, run: unknown, unique: string) => ({ unique, owner, birth: { kind: 'run-score', run } });
    const state = {
      contents: [item('did:me', `GREAT-SHUFFLE-2-${at(9).toString(36)}`, '1'), item('did:other', `GREAT-SHUFFLE-2-${at(10).toString(36)}`, '2'), item('did:me', 42, '3')],
    };
    expect(roomStarts(GREAT_SHUFFLE, state, 'did:me')).toEqual([start(`GREAT-SHUFFLE-2-${at(9).toString(36)}`, at(9))]);
    expect(roomStarts(GREAT_SHUFFLE, state, null)).toEqual([]);
  });
});

describe('minimum score', () => {
  it('counts a run from the minimum up', () => {
    expect(scoreCounts(HIGH_ROLLERS, 2499.9)).toBe(false);
    expect(scoreCounts(HIGH_ROLLERS, 2500)).toBe(true);
    expect(scoreCounts(GREAT_SHUFFLE, 0)).toBe(true);
  });

  it('puts the minimum in the room’s policy, and only there', () => {
    expect(challengePolicy(HIGH_ROLLERS).accept).toEqual({ class: ['run-score'], minLevels: { score: 2500 } });
    // The Great Shuffle's placed room must keep the policy it was placed with.
    expect(challengePolicy(GREAT_SHUFFLE).accept).toEqual({ class: ['run-score'] });
  });
});
