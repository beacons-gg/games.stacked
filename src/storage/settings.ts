import { useSyncExternalStore } from 'react';
import { readJson, writeJson } from './kv';

/** Player preferences. Kept in memory for instant reads, persisted best-effort. */
export interface Settings {
  sound: boolean;
  haptics: boolean;
  /** Local notifications (pack ready, new objectives, a dropped card won). null: never asked. */
  notifications: boolean | null;
  /** The version of the terms of use the player agreed to (src/components/terms.tsx). 0: none yet. */
  terms: number;
}

/** Sound starts off: players turn it on (the You tab or the run screen). Haptics start on. Notifications wait to be asked. */
const DEFAULTS: Settings = { sound: false, haptics: true, notifications: null, terms: 0 };
let current: Settings = DEFAULTS;
/** Changes made before the saved settings finished loading win over them. */
let changedBeforeLoad: Partial<Settings> = {};
let loaded = false;
const listeners = new Set<() => void>();

const loading = readJson<Partial<Settings>>('settings', {}).then((saved) => {
  loaded = true;
  current = { ...DEFAULTS, ...saved, ...changedBeforeLoad };
  listeners.forEach((l) => l());
});

/** The settings once the saved ones are in: for code that runs before any screen has shown them. */
export async function loadSettings(): Promise<Settings> {
  await loading;
  return current;
}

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
