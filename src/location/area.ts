import { readJson, writeJson } from '@/storage/kv';

/**
 * The player's "home area": the last place they looked for caches, so the
 * Discover screen opens there without asking for location again. Rounded to
 * about 100 m and kept on this device only; it is never sent anywhere
 * (discovery sends map cells, not positions).
 */
export interface Area {
  lat: number;
  lng: number;
  /** true when it came from the device's location, false for a default. */
  fromDevice: boolean;
}

const KEY = 'discover-area';
const round = (v: number) => Math.round(v * 1000) / 1000;

export function loadArea(): Promise<Area | null> {
  return readJson<Area | null>(KEY, null);
}

export function saveArea(lat: number, lng: number): Promise<void> {
  return writeJson(KEY, { lat: round(lat), lng: round(lng), fromDevice: true } satisfies Area);
}
