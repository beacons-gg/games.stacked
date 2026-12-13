import { DEFAULT_GAME_DATA as data } from '@/game';
import { RAID_PASS_MAX, raidRewardCard, WINS_PER_PASS, type RaidView } from '@/world';
import { useSyncExternalStore } from 'react';
import { addDeviceCards, loadDeviceCards, type OwnedCard } from './collection';
import { readJson, serialQueue, writeJsonStrict } from './kv';

/**
 * Raids on this phone (doc/raids.md): raid passes, earned one per three won
 * runs and spent to start a raid (gone whether or not the raid is beaten);
 * how many raid runs this player has played in each raid (each gets its own
 * deal); the raids they played in; and the reward for a beaten raid.
 *
 * Kept on the phone like the rest of the Arcade: a modified app could make
 * itself passes, which only lets it start raids other players enjoy.
 */
const KEY = 'raids';
/** Raids are remembered this long after joining (they close 80 minutes after starting). */
const KEEP_MS = 2 * 60 * 60 * 1000;

interface State {
  /** Won runs toward the next pass (0 to WINS_PER_PASS). */
  wins: number;
  passes: number;
  /** Raid runs played, per raid. */
  attempts: Record<string, number>;
  /** Raids this player played in, with when they joined. */
  joined: Record<string, number>;
  /** Raid-run scores not yet confirmed by the raid, by run id. */
  pending: Record<string, { raidId: string; score: number }>;
  /** When `wins` or `passes` last changed (a backup keeps the latest of any device). */
  changedAt?: number;
}

const EMPTY: State = { wins: 0, passes: 0, attempts: {}, joined: {}, pending: {} };
let cache: State | null = null;
let loading: Promise<State> | null = null;
const listeners = new Set<() => void>();
const serial = serialQueue();

export function loadRaids(): Promise<State> {
  return cache ? Promise.resolve(cache) : (loading ??= readJson<State>(KEY, EMPTY).then((s) => (cache = { ...EMPTY, ...s })));
}

async function update(fn: (s: State, now: number) => State, now = Date.now()): Promise<State> {
  return serial(async () => {
    const next = fn(await loadRaids(), now);
    // Forget raids long over.
    const joined = Object.fromEntries(Object.entries(next.joined).filter(([, at]) => now - at < KEEP_MS));
    const attempts = Object.fromEntries(Object.entries(next.attempts).filter(([id]) => id in joined));
    const pending = Object.fromEntries(Object.entries(next.pending).filter(([, p]) => p.raidId in joined));
    const saved = { ...next, joined, attempts, pending };
    await writeJsonStrict(KEY, saved);
    cache = saved;
    listeners.forEach((l) => l());
    return saved;
  });
}

export interface RaidPasses {
  /** When they last changed: 1 for passes from before the time was kept. */
  at: number;
  wins: number;
  passes: number;
}

const passesOf = (s: State): RaidPasses | null => (s.changedAt || s.wins || s.passes ? { at: s.changedAt ?? 1, wins: s.wins, passes: s.passes } : null);

/** Raid passes and progress, for the backup; null when there was never any. */
export const loadRaidPasses = async (): Promise<RaidPasses | null> => passesOf(await loadRaids());

/** Change raid passes in one step (merging a backup in), keeping the time they come with. */
export async function replaceRaidPasses(change: (p: RaidPasses | null) => RaidPasses | null): Promise<void> {
  await update((s) => {
    const p = change(passesOf(s));
    return p ? { ...s, wins: p.wins, passes: p.passes, changedAt: p.at } : s;
  });
}

/**
 * A full run was won (Arcade or a community challenge; not a stack's or a
 * raid's short run). Returns true when it completed a pass. At the pass
 * limit the bar stays full until a pass is used.
 */
export async function recordWinForPass(now = Date.now()): Promise<boolean> {
  let earned = false;
  await update((s) => {
    if (s.passes >= RAID_PASS_MAX) return { ...s, wins: Math.min(WINS_PER_PASS, s.wins + 1), changedAt: now };
    const wins = s.wins + 1;
    if (wins < WINS_PER_PASS) return { ...s, wins, changedAt: now };
    earned = true;
    return { ...s, wins: 0, passes: s.passes + 1, changedAt: now };
  }, now);
  return earned;
}

/** Spend a pass on a raid just started. */
export function spendPass(raidId: string, now = Date.now()): Promise<State> {
  return update((s) => {
    if (s.passes <= 0) throw new Error('No raid pass to use.');
    // A full bar (wins earned at the pass limit) is a pass waiting for a free slot: it takes the spent one's place.
    const refill = s.wins >= WINS_PER_PASS;
    return { ...s, passes: refill ? s.passes : s.passes - 1, wins: refill ? 0 : s.wins, changedAt: now, joined: { ...s.joined, [raidId]: now } };
  }, now);
}

/** The next raid run in this raid: its attempt number (each attempt gets a fresh deal). */
export async function nextAttempt(raidId: string, now = Date.now()): Promise<number> {
  const s = await update((s) => ({
    ...s,
    attempts: { ...s.attempts, [raidId]: (s.attempts[raidId] ?? 0) + 1 },
    joined: { ...s.joined, [raidId]: s.joined[raidId] ?? now },
  }), now);
  return s.attempts[raidId];
}

/** A raid run finished: keep its score until the raid confirms it (src/beacon/raids.ts sends it). */
export function queueRaidScore(raidId: string, runId: string, score: number, now = Date.now()): Promise<State> {
  return update((s) => ({
    ...s,
    pending: { ...s.pending, [runId]: { raidId, score: Math.max(0, Math.floor(score)) } },
    joined: { ...s.joined, [raidId]: s.joined[raidId] ?? now },
  }), now);
}

/** The raid confirmed this run's score (or it can't be sent any more). */
export function clearRaidScore(runId: string): Promise<State> {
  return update((s) => {
    const { [runId]: _, ...rest } = s.pending;
    return { ...s, pending: rest };
  });
}

/** Scores still waiting to reach their raid (all, or one raid's). */
export async function pendingRaidScores(raidId?: string): Promise<{ runId: string; raidId: string; score: number }[]> {
  return Object.entries((await loadRaids()).pending)
    .filter(([, p]) => !raidId || p.raidId === raidId)
    .map(([runId, p]) => ({ runId, ...p }));
}

/** Raids this player played in that may still have a result to show. */
export async function joinedRaids(): Promise<string[]> {
  return Object.keys((await loadRaids()).joined);
}

/** The reward for a beaten raid, as a card in the collection (src/world/raids draws it). */
export function raidReward(view: Pick<RaidView, 'id' | 'beaten'>, now = Date.now()): OwnedCard | null {
  const c = raidRewardCard(data, view);
  if (!c || !view.beaten) return null;
  return {
    unique: `raid:${view.id}`,
    origin: 'device',
    rank: c.playing.rank,
    suit: c.playing.suit,
    variant: c.variant,
    back: c.back,
    room: '',
    source: `Raid, ${view.beaten.party === 1 ? 'solo' : `party of ${view.beaten.party}`}`,
    minter: '',
    acquiredAt: now,
  };
}

/** Add a beaten raid's reward if this player scored in it. Returns the card when it's new. */
export async function claimRaidReward(view: RaidView, myDid: string, now = Date.now()): Promise<OwnedCard | null> {
  // A beaten raid is read again on every hit and every visit: check the collection once per session.
  if (claimed.has(view.id)) return null;
  const card = raidReward(view, now);
  if (!card || !view.party.some((p) => p.did === myDid)) return null;
  const isNew = !(await loadDeviceCards()).some((c) => c.unique === card.unique);
  if (isNew) await addDeviceCards([card]);
  claimed.add(view.id);
  if (!isNew) return null;
  if (!news.includes(view.id)) setNews([...news, view.id]);
  return card;
}
const claimed = new Set<string>();

/** Raids that broke the House while the player was away, told about (Play, World) until they open one. */
let news: string[] = [];
const newsListeners = new Set<() => void>();
function setNews(next: string[]) {
  news = next;
  newsListeners.forEach((l) => l());
}

/** The player opened the raid: its news is told. */
export function seenRaidNews(raidId: string): void {
  if (news.includes(raidId)) setNews(news.filter((id) => id !== raidId));
}

function subscribeNews(l: () => void) {
  newsListeners.add(l);
  return () => {
    newsListeners.delete(l);
  };
}
const latestNews = () => news.at(-1) ?? null;

/** The latest raid won while the player was away that they haven't opened yet. */
export function useRaidNews(): string | null {
  return useSyncExternalStore(subscribeNews, latestNews, latestNews);
}

/** For tests. */
export function resetRaidsCache(): void {
  cache = null;
  loading = null;
  claimed.clear();
  news = [];
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (!cache) loadRaids().then(l);
  return () => {
    listeners.delete(l);
  };
}
const snapshot = () => cache;

/** Live raid state on this phone: passes and progress (null until loaded). */
export function useRaidPasses(): State | null {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
