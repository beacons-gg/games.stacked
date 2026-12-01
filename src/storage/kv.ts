import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Tiny JSON key-value layer. AsyncStorage works on iOS, Android and web
 * (localStorage). Failures never break play: reads fall back, writes are
 * best-effort. Swap this for SQLite later without touching callers.
 */
const PREFIX = 'stacked:';

export async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function writeJson(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage full or unavailable (private browsing): keep playing.
  }
}

/** Like writeJson, but throws: for records that must not be lost silently (a signed contribution). */
export async function writeJsonStrict(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
}

/**
 * A queue for one store's read-modify-write changes: each runs after the one
 * before it settles, so two changes close together never overwrite each other.
 */
export function serialQueue(): <T>(fn: () => Promise<T>) => Promise<T> {
  let queue: Promise<unknown> = Promise.resolve();
  return (fn) => {
    const next = queue.then(fn, fn);
    queue = next.catch(() => {});
    return next;
  };
}

export async function remove(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(PREFIX + key);
  } catch {
    // ignore
  }
}

/**
 * Every STACKED key on this device, gone: for deleting the player's identity
 * and everything with it. Throws, so the player hears when it didn't work.
 */
export async function clearAll(): Promise<void> {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
  await AsyncStorage.multiRemove(keys);
}
