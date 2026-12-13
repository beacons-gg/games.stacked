import { ulid } from 'ulid';
import { describe, expect, it } from 'vitest';
import { challengePhase, formatAgo, formatDuration, formatDurationShort, impactShare, playerNickname, recentActivity } from '../challenges/activity';
import { GREAT_SHUFFLE as def } from '../challenges/definitions';
import { summarizeChallenge, type RoomItem } from '../challenges/progress';

const item = (owner: string, score: number, time: number): RoomItem => ({
  unique: ulid(time),
  owner,
  birth: { kind: 'run-score', score },
  match: { class: 'run-score', levels: { score } },
});

describe('challengePhase', () => {
  const before = Date.parse(def.endsAt) - 3 * 86_400_000;
  it('is open, then goal reached, then ended', () => {
    const open = summarizeChallenge(def, { phase: 'open', contents: [] });
    expect(challengePhase(def, open, before)).toEqual({ kind: 'open', endsInMs: 3 * 86_400_000 });
    const reached = summarizeChallenge(def, { phase: 'open', contents: [item('a', def.rewards[0].goal, before)] });
    expect(challengePhase(def, reached, before).kind).toBe('goal-reached');
    expect(challengePhase(def, reached, Date.parse(def.endsAt) + 1).kind).toBe('ended');
    expect(challengePhase(def, summarizeChallenge(def, { phase: 'ended' }), before).kind).toBe('ended');
  });
});

describe('formatting', () => {
  it('formats durations and ages', () => {
    expect(formatDuration(3 * 86_400_000 + 4 * 3_600_000)).toBe('3d 4h');
    expect(formatDuration(2 * 3_600_000 + 5 * 60_000)).toBe('2h 5m');
    expect(formatDuration(30_000)).toBe('1m');
    expect(formatDurationShort(3 * 86_400_000 + 4 * 3_600_000)).toBe('3d');
    expect(formatDurationShort(22 * 3_600_000 + 59 * 60_000)).toBe('22h');
    expect(formatDurationShort(59 * 60_000)).toBe('59m');
    expect(formatDurationShort(10_000)).toBe('1m');
    expect(formatAgo(10_000)).toBe('just now');
    expect(formatAgo(5 * 60_000)).toBe('5m ago');
  });
});

describe('playerNickname', () => {
  it('is stable and readable', () => {
    const did = 'did:key:z6MkhQcnap5nvYkmbhmgN23HBHS4krxMaDNduuk25sgR75VD';
    expect(playerNickname(did)).toBe(playerNickname(did));
    expect(playerNickname(did)).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    const names = new Set(Array.from({ length: 50 }, (_, i) => playerNickname(`did:key:test${i}`)));
    expect(names.size).toBeGreaterThan(30);
  });
});

describe('recentActivity', () => {
  it('lists newest first, marks your own, and drops duplicates', () => {
    const t = Date.UTC(2026, 10, 25, 12);
    const mine = item('me', 300, t + 2000);
    const state = { contents: [item('alice', 100, t), mine, mine, item('bob', 200, t + 1000)] };
    const feed = recentActivity(state, 'me');
    expect(feed.map((e) => e.score)).toEqual([300, 200, 100]);
    expect(feed[0]).toMatchObject({ who: 'You', mine: true, at: t + 2000 });
    expect(feed[1].who).toBe(playerNickname('bob'));
    expect(recentActivity(state, null, 2)).toHaveLength(2);
    expect(recentActivity(null, 'me')).toEqual([]);
  });

  it('leaves out blocked players before the limit, never your own lines', () => {
    const t = Date.UTC(2026, 10, 25, 12);
    const state = { contents: [item('alice', 100, t), item('bob', 200, t + 1000), item('bob', 250, t + 1500), item('me', 300, t + 2000)] };
    expect(recentActivity(state, 'me', 2, ['bob']).map((e) => e.score)).toEqual([300, 100]);
    expect(recentActivity(state, 'me', 8, ['me']).map((e) => e.score)).toEqual([300, 250, 200, 100]);
  });
});

describe('impactShare', () => {
  it('is your part of the total', () => {
    const p = summarizeChallenge(def, { contents: [item('me', 250, 1), item('x', 750, 2)] }, 'me');
    expect(impactShare(p)).toBeCloseTo(0.25);
    expect(impactShare(null)).toBe(0);
  });
});
