import type { ObjectiveProgress } from '@/progress/objectives';
import { loadBlockChanges, replaceBlockChanges } from '@/storage/blocked';
import { loadCacheRooms, loadHeldCards, loadLedgerCopies, replaceCacheRooms, replaceHeldCards, replaceLedger } from '@/storage/collection';
import { firstDropGiftGiven, replaceFirstDropGift } from '@/storage/cosmetics';
import { loadSavedDeck, replaceSavedDeck } from '@/storage/deck';
import { loadAchievements, replaceAchievements } from '@/storage/progress';
import { loadRaidPasses, replaceRaidPasses } from '@/storage/raids';
import { loadProfile, updateProfile } from '@/storage/saves';
import { getSettings, loadSettings, updateSettings } from '@/storage/settings';
import { loadShares, replaceShares, type Share } from '@/storage/shares';
import { loadStreetBest, replaceStreetBest } from '@/storage/street';
import { canonicalJson } from '@beaconsgg/protocol-types';
import { mergeParts, mergeSaves } from './merge';
import { EMPTY_SAVE, type Achievement, type SaveParts, type SaveV1 } from './save';

/** Where each part of a save lives on the phone: read it, and change it inside its store's own queue. */
type Field<T> = { load: () => Promise<T>; replace: (change: (cur: T) => T) => Promise<unknown> };

const byItem = (shares: Share[]) => Object.fromEntries(shares.map((s) => [s.item, s]));

const achievementOf = (p: ObjectiveProgress): Achievement => ({
  count: p.count,
  done: p.done,
  ...(p.doneAt !== undefined && { doneAt: p.doneAt }),
  claimed: p.claimed,
});
const achievementsOf = (all: Record<string, ObjectiveProgress>) => Object.fromEntries(Object.entries(all).map(([id, p]) => [id, achievementOf(p)]));

const FIELDS: { [K in keyof SaveParts]: Field<SaveParts[K]> } = {
  held: { load: loadHeldCards, replace: replaceHeldCards },
  ledger: { load: loadLedgerCopies, replace: replaceLedger },
  cacheRooms: { load: loadCacheRooms, replace: replaceCacheRooms },
  deck: { load: loadSavedDeck, replace: replaceSavedDeck },
  shares: {
    load: async () => byItem(await loadShares()),
    replace: (change) => replaceShares((shares) => Object.values(change(byItem(shares)))),
  },
  firstDropGift: { load: firstDropGiftGiven, replace: replaceFirstDropGift },
  achievements: {
    load: async () => achievementsOf(await loadAchievements()),
    replace: (change) =>
      replaceAchievements((all) =>
        // The per-run scratch stays this phone's.
        Object.fromEntries(Object.entries(change(achievementsOf(all))).map(([id, a]): [string, ObjectiveProgress] => [id, { ...all[id], ...a }])),
      ),
  },
  arcade: { load: loadProfile, replace: updateProfile },
  raids: { load: loadRaidPasses, replace: replaceRaidPasses },
  streetBest: { load: loadStreetBest, replace: replaceStreetBest },
  blocked: { load: loadBlockChanges, replace: replaceBlockChanges },
  terms: {
    load: async () => (await loadSettings()).terms,
    replace: async (change) => {
      await loadSettings();
      updateSettings({ terms: change(getSettings().terms) });
    },
  },
};

const KEYS = Object.keys(FIELDS) as (keyof SaveParts)[];

/** What this phone holds, as a save. */
export async function readLocalSave(): Promise<SaveV1> {
  const parts = await Promise.all(KEYS.map((k) => FIELDS[k].load()));
  const save = { v: 1, ...Object.fromEntries(KEYS.map((k, i) => [k, parts[i]])) } as SaveV1;
  // Merged with nothing: lists sorted, and cards that left since they were acquired dropped.
  return mergeSaves(save, EMPTY_SAVE);
}

const same = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b);

/**
 * Merge a save (another device's, or the last one synced) into what this phone
 * holds. Returns false, writing nothing, when the phone holds all of it
 * already. Otherwise each part the save adds to merges inside its store's own
 * queue, so a change the player makes meanwhile is kept: merging only ever adds
 * what the save knows and the phone doesn't.
 */
export async function mergeIntoLocal(save: SaveV1): Promise<boolean> {
  const local = await readLocalSave();
  const merged = mergeSaves(local, save);
  const changed = KEYS.filter((k) => !same(merged[k], local[k]));
  await Promise.all(changed.map((k) => mergeField(k, save[k])));
  return changed.length > 0;
}

function mergeField<K extends keyof SaveParts>(k: K, theirs: SaveParts[K]): Promise<unknown> {
  return FIELDS[k].replace((cur) => mergeParts[k](cur, theirs));
}
