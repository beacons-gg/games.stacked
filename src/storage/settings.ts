import { useSyncExternalStore } from 'react';
import type { DistanceUnit } from '@/world/geo';
import { readJson, writeJson } from './kv';

/** Player preferences. Kept in memory for instant reads, persisted best-effort. */
export interface Settings {
  sound: boolean;
  haptics: boolean;
  /** Local notifications (pack ready, new objectives, a dropped card won). null: never asked. */
  notifications: boolean | null;
  /** The version of the terms of use the player agreed to (src/components/terms.tsx). 0: none yet. */
  terms: number;
  /** Miles (and feet) or kilometres (and metres), for every distance the app shows. */
  distance: DistanceUnit;
}

/** Sound starts off: players turn it on (the You tab or the run screen). Haptics start on. Notifications wait to be asked. Distances start in miles. */
const DEFAULTS: Settings = { sound: false, haptics: true, notifications: null, terms: 0, distance: 'mi' };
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

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getDistanceUnit = () => current.distance;

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, getSettings);
}

/** The player's distance unit alone: a change to another setting doesn't redraw what uses it. */
export function useDistanceUnit(): DistanceUnit {
  return useSyncExternalStore(subscribe, getDistanceUnit, getDistanceUnit);
}
