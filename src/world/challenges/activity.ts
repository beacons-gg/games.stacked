import { decodeTime } from 'ulid';
import type { ChallengeDefinition } from '../types';
import { uniqueContents, type ChallengeProgress, type ChallengeRoomState } from './progress';

/** Where a challenge is in its life, for the banner at the top of its screen. */
export type ChallengePhase =
  | { kind: 'upcoming'; startsInMs: number }
  | { kind: 'open'; endsInMs: number }
  | { kind: 'goal-reached'; endsInMs: number }
  | { kind: 'ended' };

export function challengePhase(def: ChallengeDefinition, progress: ChallengeProgress | null, now = Date.now()): ChallengePhase {
  const startsInMs = def.startsAt ? Date.parse(def.startsAt) - now : 0;
  if (startsInMs > 0 || progress?.upcoming) return { kind: 'upcoming', startsInMs: Math.max(0, startsInMs) };
  const endsInMs = Date.parse(def.endsAt) - now;
  if (endsInMs <= 0 || (progress && !progress.open)) return { kind: 'ended' };
  return progress?.goalReached ? { kind: 'goal-reached', endsInMs } : { kind: 'open', endsInMs };
}

/** The challenge takes runs now (open, with or without its goal reached). */
export function isTaking(phase: ChallengePhase): phase is Extract<ChallengePhase, { kind: 'open' | 'goal-reached' }> {
  return phase.kind === 'open' || phase.kind === 'goal-reached';
}

export function formatDuration(ms: number): string {
  if (ms <= 0) return 'now';
  const m = Math.floor(ms / 60_000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m % 60}m`;
  return `${Math.max(1, m)}m`;
}

/** A duration in its largest unit, beside a clock icon: "3d", "22h", "5m". */
export function formatDurationShort(ms: number): string {
  const m = Math.max(1, Math.floor(ms / 60_000));
  if (m >= 1440) return `${Math.floor(m / 1440)}d`;
  if (m >= 60) return `${Math.floor(m / 60)}h`;
  return `${m}m`;
}

export function formatAgo(ms: number): string {
  if (ms < 60_000) return 'just now';
  return `${formatDuration(ms)} ago`;
}

export const ADJECTIVES = [
  'Lucky', 'Wild', 'Golden', 'Sly', 'Bold', 'Quiet', 'Rapid', 'Neon', 'Cosmic', 'Brave', 'Clever', 'Dizzy',
  'Electric', 'Fuzzy', 'Glitchy', 'Happy', 'Icy', 'Jolly', 'Mighty', 'Nimble', 'Plucky', 'Royal', 'Shiny', 'Velvet',
];
export const ANIMALS = [
  'Otter', 'Fox', 'Raven', 'Badger', 'Heron', 'Lynx', 'Panda', 'Gecko', 'Moth', 'Puffin', 'Hare', 'Owl',
  'Koi', 'Bison', 'Crane', 'Falcon', 'Mole', 'Newt', 'Seal', 'Stoat', 'Toad', 'Wren', 'Yak', 'Zebra',
];

/**
 * A friendly, stable nickname for a Beacon identity. Purely cosmetic and not
 * unique (players can share one); it exists so the feed shows people, not keys.
 */
export function playerNickname(did: string): string {
  let h = 2166136261;
  for (let i = 0; i < did.length; i++) h = Math.imul(h ^ did.charCodeAt(i), 16777619) >>> 0;
  return `${ADJECTIVES[h % ADJECTIVES.length]} ${ANIMALS[Math.floor(h / ADJECTIVES.length) % ANIMALS.length]}`;
}

export interface ActivityEntry {
  unique: string;
  /** Who contributed (their identity), to look up their profile; null if unknown. */
  did: string | null;
  /** Their generated nickname ('You' for the player), shown until a profile is found. */
  who: string;
  mine: boolean;
  score: number;
  /** When it was contributed (from the item's ULID), ms since epoch; null if unknown. */
  at: number | null;
}

export function itemTime(unique: string): number | null {
  try {
    return decodeTime(unique);
  } catch {
    return null;
  }
}

/**
 * The latest contributions, newest first, without duplicates (beacon.server#3).
 * Lines from `hidden` players (blocked on this device) are left out before the
 * limit, so the feed stays full; the player's own lines never are.
 */
export function recentActivity(state: ChallengeRoomState | null | undefined, myDid: string | null, limit = 8, hidden: readonly string[] = []): ActivityEntry[] {
  return uniqueContents(state)
    .filter((i) => !i.owner || i.owner === myDid || !hidden.includes(i.owner))
    .map((i) => ({
      unique: i.unique,
      did: i.owner ?? null,
      who: i.owner === myDid ? 'You' : i.owner ? playerNickname(i.owner) : 'Someone',
      mine: !!myDid && i.owner === myDid,
      score: Number(i.match?.levels?.score ?? 0) || 0,
      at: itemTime(i.unique),
    }))
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
    .slice(0, limit);
}

export interface TopPlayer {
  did: string;
  mine: boolean;
  /** Everything they added. */
  total: number;
  runs: number;
}

/**
 * The challenge's leaderboard: everyone who contributed, biggest total
 * first, one line each (a feed of the latest runs repeats the keenest
 * player). Players blocked on this device are left out, never the player.
 */
export function topContributors(state: ChallengeRoomState | null | undefined, myDid: string | null, limit = 5, hidden: readonly string[] = []): TopPlayer[] {
  const by = new Map<string, TopPlayer>();
  for (const i of uniqueContents(state)) {
    if (!i.owner || (i.owner !== myDid && hidden.includes(i.owner))) continue;
    const p = by.get(i.owner) ?? { did: i.owner, mine: i.owner === myDid, total: 0, runs: 0 };
    p.total += Number(i.match?.levels?.score ?? 0) || 0;
    p.runs += 1;
    by.set(i.owner, p);
  }
  return [...by.values()].sort((a, b) => b.total - a.total).slice(0, limit);
}

/** The player's share of the community total, 0..1. */
export function impactShare(progress: ChallengeProgress | null): number {
  if (!progress?.me || progress.total <= 0) return 0;
  return progress.me.contributed / progress.total;
}

/** A short span as a clock: "4:07". */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
