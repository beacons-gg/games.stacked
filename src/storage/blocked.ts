import { useSyncExternalStore } from 'react';
import { readJson, writeJson } from './kv';

/**
 * Players this player blocked, by Beacon identity (DID). Kept on this device:
 * a blocked player shows as their generated nickname with no avatar, and
 * their lines in feeds are hidden. Their contributions still count.
 */
const KEY = 'blocked-players';

let blocked: readonly string[] = [];
const listeners = new Set<() => void>();

function set(next: readonly string[]) {
  blocked = next;
  listeners.forEach((l) => l());
}

const loading = readJson<string[]>(KEY, []).then(set);

/** Every change waits for the saved list, so an early block never overwrites it with a partial one. */
function change(fn: (list: readonly string[]) => readonly string[]) {
  void loading.then(() => {
    set(fn(blocked));
    writeJson(KEY, blocked);
  });
}

export function blockPlayer(did: string): void {
  change((list) => (list.includes(did) ? list : [...list, did]));
}

export function unblockPlayer(did: string): void {
  change((list) => list.filter((d) => d !== did));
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
