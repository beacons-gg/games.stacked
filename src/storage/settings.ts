import { useSyncExternalStore } from 'react';
import { readJson, writeJson } from './kv';

/** Player preferences. Kept in memory for instant reads, persisted best-effort. */
export interface Settings {
  sound: boolean;
  haptics: boolean;
}

/** Sound starts off: players turn it on (Home or the run screen). Haptics start on. */
const DEFAULTS: Settings = { sound: false, haptics: true };
let current: Settings = DEFAULTS;
/** Changes made before the saved settings finished loading win over them. */
let changedBeforeLoad: Partial<Settings> = {};
let loaded = false;
const listeners = new Set<() => void>();

readJson<Partial<Settings>>('settings', {}).then((saved) => {
  loaded = true;
  current = { ...DEFAULTS, ...saved, ...changedBeforeLoad };
  listeners.forEach((l) => l());
});

export function getSettings(): Settings {
  return current;
}

export function updateSettings(change: Partial<Settings>): void {
  if (!loaded) changedBeforeLoad = { ...changedBeforeLoad, ...change };
  current = { ...current, ...change };
  listeners.forEach((l) => l());
  writeJson('settings', current);
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getSettings,
    getSettings,
  );
}
