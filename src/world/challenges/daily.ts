import { dailyPeriod } from '@/collection/packs';
import type { ChallengeDefinition } from '../types';
import { uniqueContents, type ChallengeRoomState } from './progress';

/**
 * A challenge's daily runs and minimum score. Runs a day are kept by the app
 * (Beacon can't cap a player's contributions, beacon.server#4): a run is used
 * when it starts, and the day turns at local midnight, like Street Deal's (`dailyPeriod`).
 */

/** A challenge run's start, kept on the device to count the day's runs. */
export interface ChallengeStart {
  challengeId: string;
  runId: string;
  at: number;
}

/** STACKED is younger than this: an earlier "time" in a run id isn't one. */
const EPOCH = Date.UTC(2025, 0, 1);

/** When a run started, from its id (`<seed>-<start in base 36>`, see createRun); null if it isn't one. */
export function runStartedAt(runId: string): number | null {
  const tail = runId.slice(runId.lastIndexOf('-') + 1);
  const at = /^[0-9a-z]+$/.test(tail) ? parseInt(tail, 36) : NaN;
  return at > EPOCH && at < 8.64e15 ? at : null;
}

/** Runs the player can still start today (each run counted once); null when the challenge has no daily limit. */
export function runsLeftToday(def: ChallengeDefinition, starts: readonly ChallengeStart[], now: number): number | null {
  const perDay = def.contribution.runsPerDay;
  if (!perDay) return null;
  const today = dailyPeriod(now);
  const used = new Set(starts.filter((s) => s.challengeId === def.id && dailyPeriod(s.at) === today).map((s) => s.runId)).size;
  return Math.max(0, perDay - used);
}

/**
 * The player's runs already in the room, as starts: another device or a
 * reinstall can't give the same identity a fresh day.
 */
export function roomStarts(def: ChallengeDefinition, state: ChallengeRoomState | null | undefined, myDid: string | null): ChallengeStart[] {
  if (!myDid) return [];
  return uniqueContents(state).flatMap((i) => {
    const runId = i.owner === myDid ? i.birth?.run : undefined;
    const at = typeof runId === 'string' ? runStartedAt(runId) : null;
    return typeof runId === 'string' && at ? [{ challengeId: def.id, runId, at }] : [];
  });
}

/** Whether a run's score counts toward the challenge (the room refuses lower ones). */
export function scoreCounts(def: ChallengeDefinition, score: number): boolean {
  return Math.floor(score) >= (def.contribution.minScore ?? 0);
}

/** "Runs under 2,500 don’t count toward High Rollers." */
export function belowMinimumMessage(def: ChallengeDefinition): string {
  return `Runs under ${(def.contribution.minScore ?? 0).toLocaleString('en-US')} don’t count toward ${def.title}.`;
}
