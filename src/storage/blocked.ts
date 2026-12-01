import { useSyncExternalStore } from 'react';
import { readJson, writeJson } from './kv';

/**
 * Players this player blocked, by Beacon identity (DID). Kept on this device:
 * a blocked player shows as their generated nickname with no avatar, and
 * their lines in feeds are hidden. Their contributions still count.
 */
const KEY = 'blocked-players';

let blocked: readonly string[] = [];
/** Blocks and unblocks made before the saved list finished loading win over it. */
let changedBeforeLoad: { add: Set<string>; drop: Set<string> } | null = { add: new Set(), drop: new Set() };
const listeners = new Set<() => void>();

function set(next: readonly string[]) {
  blocked = next;
  listeners.forEach((l) => l());
}

readJson<string[]>(KEY, []).then((saved) => {
  const early = changedBeforeLoad!;
  changedBeforeLoad = null;
  set([...new Set([...saved, ...early.add])].filter((did) => !early.drop.has(did)));
  if (early.add.size || early.drop.size) writeJson(KEY, blocked);
});

export function isBlocked(did: string): boolean {
  return blocked.includes(did);
}

export function blockPlayer(did: string): void {
  if (isBlocked(did)) return;
  changedBeforeLoad?.add.add(did);
  changedBeforeLoad?.drop.delete(did);
  set([...blocked, did]);
  writeJson(KEY, blocked);
}

export function unblockPlayer(did: string): void {
  changedBeforeLoad?.drop.add(did);
  changedBeforeLoad?.add.delete(did);
  set(blocked.filter((d) => d !== did));
  writeJson(KEY, blocked);
}

/** The blocked identities, oldest first; re-renders when the list changes. */
export function useBlockedPlayers(): readonly string[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => blocked,
    () => blocked,
  );
}
