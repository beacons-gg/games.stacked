import { runsLeftToday, type ChallengeDefinition, type ChallengeStart } from '@/world';
import { readJson, serialQueue, writeJson } from './kv';

/**
 * When this player's challenge runs started, to count the day's runs
 * (src/world/challenges/daily.ts). Only the last two days are kept. Every
 * change goes through one queue, so a check and its record are one step.
 */
const KEY = 'challenge-starts';
const KEEP_MS = 2 * 24 * 60 * 60 * 1000;
const queue = serialQueue();

const loadStarts = () => readJson<ChallengeStart[]>(KEY, []);

/** `all` with the starts not yet in it (by challenge and run), less those too old to matter. Writes only on a change. */
async function merge(all: ChallengeStart[], starts: readonly ChallengeStart[], now: number): Promise<ChallengeStart[]> {
  const has = new Set(all.map((s) => `${s.challengeId}:${s.runId}`));
  const added = starts.filter((s) => now - s.at < KEEP_MS && !has.has(`${s.challengeId}:${s.runId}`));
  const kept = [...all, ...added].filter((s) => now - s.at < KEEP_MS);
  if (added.length || kept.length !== all.length) await writeJson(KEY, kept);
  return kept;
}

/** Adds starts not yet recorded (the player's runs found in a room) and returns them all. */
export function addChallengeStarts(starts: readonly ChallengeStart[], now = Date.now()): Promise<ChallengeStart[]> {
  return queue(async () => merge(await loadStarts(), starts, now));
}

/** Uses one of today's runs for a run starting now; false when none are left. */
export function startChallengeRun(def: ChallengeDefinition, runId: string, at: number): Promise<boolean> {
  return queue(async () => {
    const all = await loadStarts();
    if (runsLeftToday(def, all, at) === 0) return false;
    await merge(all, [{ challengeId: def.id, runId, at }], at);
    return true;
  });
}
