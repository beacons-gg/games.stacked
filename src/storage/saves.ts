import { DEFAULT_GAME_DATA, withKnownVariants, type HandTypeId, type RunState } from '@/game';
import { readJson, remove, serialQueue, writeJson } from './kv';

const PROFILE_KEY = 'profile';

/** Save slots: the Arcade run, and one per challenge so they never overwrite each other. */
export type RunSlot = 'arcade' | `challenge:${string}`;
const runKey = (slot: RunSlot) => (slot === 'arcade' ? 'run' : `run:${slot}`);

export async function loadRun(slot: RunSlot = 'arcade'): Promise<RunState | null> {
  const run = await readJson<RunState | null>(runKey(slot), null);
  // Discard saves from an incompatible engine version or finished runs.
  if (!run || run.version !== 1 || run.phase === 'won' || run.phase === 'lost') return null;
  return withKnownVariants(DEFAULT_GAME_DATA, { ...run, deckVariants: run.deckVariants ?? {} });
}

export function saveRun(run: RunState, slot: RunSlot = 'arcade'): Promise<void> {
  return run.phase === 'won' || run.phase === 'lost' ? remove(runKey(slot)) : writeJson(runKey(slot), run);
}

/** Local-only player record. Not verified by anyone: never present it as such. */
export interface Profile {
  bestScore: number;
  bestRound: number;
  runs: number;
  wins: number;
  bestHand: { score: number; handType: HandTypeId } | null;
  /** Special cards the player has been offered at least once. */
  seenUpgrades: string[];
  /** Special cards the player has picked at least once. */
  pickedUpgrades: string[];
}

const EMPTY_PROFILE: Profile = {
  bestScore: 0,
  bestRound: 0,
  runs: 0,
  wins: 0,
  bestHand: null,
  seenUpgrades: [],
  pickedUpgrades: [],
};

export async function loadProfile(): Promise<Profile> {
  return { ...EMPTY_PROFILE, ...(await readJson<Partial<Profile>>(PROFILE_KEY, {})) };
}

/** Every change goes through one queue, so a run ending while a backup merges in is never lost. */
const profileWrites = serialQueue();

export function updateProfile(change: (p: Profile) => Profile): Promise<Profile> {
  return profileWrites(async () => {
    const next = change(await loadProfile());
    await writeJson(PROFILE_KEY, next);
    return next;
  });
}

const union = (a: string[], b: readonly string[]) => [...new Set([...a, ...b])];

/** Note the bonus cards on offer as met. Returns the ones the player hadn't met before. */
export async function noteOffer(offer: readonly string[]): Promise<string[]> {
  let fresh: string[] = [];
  await updateProfile((p) => {
    fresh = offer.filter((id) => !p.seenUpgrades.includes(id));
    return { ...p, seenUpgrades: union(p.seenUpgrades, offer) };
  });
  return fresh;
}

/** Record a finished run; returns whether it set a new best score. */
export async function recordRunEnd(run: RunState): Promise<{ profile: Profile; newBest: boolean }> {
  let newBest = false;
  const profile = await updateProfile((p) => {
    newBest = run.totalScore > p.bestScore;
    const hand = run.stats.bestHand;
    return {
      ...p,
      runs: p.runs + 1,
      wins: p.wins + (run.phase === 'won' ? 1 : 0),
      bestScore: Math.max(p.bestScore, run.totalScore),
      bestRound: Math.max(p.bestRound, run.phase === 'won' ? run.round : run.round - 1),
      bestHand:
        hand && (!p.bestHand || hand.score > p.bestHand.score)
          ? { score: hand.score, handType: hand.handType }
          : p.bestHand,
      pickedUpgrades: union(p.pickedUpgrades, run.upgrades),
      seenUpgrades: union(p.seenUpgrades, run.upgrades),
    };
  });
  return { profile, newBest };
}
