import { useSyncExternalStore } from 'react';
import { readJson, serialQueue, writeJson } from './kv';

/**
 * Players this player blocked, by Beacon identity (DID). Kept on this device:
 * a blocked player shows as their generated nickname with no avatar, and
 * their lines in feeds are hidden. Their contributions still count.
 *
 * Each block and unblock keeps its time, so a backup keeps the latest change
 * of any of the player's devices (src/backup/merge.ts).
 */
export interface BlockChange {
  blocked: boolean;
  /** When: 1 for a block from before the time was kept. */
  at: number;
}

const KEY = 'block-changes';
/** Builds before block times kept only the list. */
const LEGACY_KEY = 'blocked-players';

let changes: Record<string, BlockChange> = {};
let blocked: readonly string[] = [];
const listeners = new Set<() => void>();

function set(next: Record<string, BlockChange>) {
  changes = next;
  blocked = Object.keys(next).filter((did) => next[did].blocked);
  listeners.forEach((l) => l());
}

const loading = readJson<Record<string, BlockChange> | null>(KEY, null).then(async (saved) =>
  set(saved ?? Object.fromEntries((await readJson<string[]>(LEGACY_KEY, [])).map((did) => [did, { blocked: true, at: 1 }]))),
);
const writes = serialQueue();

/** Every change waits for the saved list, so an early block never overwrites it with a partial one, and for the change before. */
export function replaceBlockChanges(change: (all: Record<string, BlockChange>) => Record<string, BlockChange>): Promise<void> {
  return writes(async () => {
    await loading;
    set(change(changes));
    await writeJson(KEY, changes);
  });
}

/** Every player blocked or unblocked here, with when (including a change still being saved). */
export const loadBlockChanges = (): Promise<Record<string, BlockChange>> => writes(async () => (await loading, changes));

export function blockPlayer(did: string): void {
  // Appended, so the list stays oldest first.
  void replaceBlockChanges(({ [did]: _, ...rest }) => ({ ...rest, [did]: { blocked: true, at: Date.now() } }));
}

export function unblockPlayer(did: string): void {
  void replaceBlockChanges((all) => ({ ...all, [did]: { blocked: false, at: Date.now() } }));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const snapshot = () => blocked;

/** The blocked identities, oldest first; re-renders when the list changes. */
export function useBlockedPlayers(): readonly string[] {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
