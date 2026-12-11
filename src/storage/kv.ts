import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Tiny JSON key-value layer. AsyncStorage works on iOS, Android and web
 * (localStorage). Failures never break play: reads fall back, writes are
 * best-effort. Swap this for SQLite later without touching callers.
 */
const PREFIX = 'stacked:';
/** Closed by wipeAndClose: the session is ending, so nothing more is written. */
let closed = false;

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
    await writeJsonStrict(key, value);
  } catch {
    // Storage full or unavailable (private browsing): keep playing.
  }
}

/** Like writeJson, but throws: for records that must not be lost silently (a signed contribution). */
export async function writeJsonStrict(key: string, value: unknown): Promise<void> {
  if (closed) throw new Error('Storage is closed: STACKED is starting again.');
  await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
  writeListeners.forEach((l) => l(key));
}

const writeListeners = new Set<(key: string) => void>();

/** Told the key of every record written, after it's stored: the backup notices the player changed something. */
export function subscribeWrites(listener: (key: string) => void): () => void {
  writeListeners.add(listener);
  return () => {
    writeListeners.delete(listener);
  };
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

/**
 * Plain text records under `prefix`, for a library that keeps its own (the
 * backup SDK's). Wiped with the rest, and not told to write listeners.
 */
export function textStore(prefix: string) {
  return {
    getItem: (key: string) => AsyncStorage.getItem(PREFIX + prefix + key),
    setItem: async (key: string, value: string) => {
      if (closed) throw new Error('Storage is closed: STACKED is starting again.');
      await AsyncStorage.setItem(PREFIX + prefix + key, value);
    },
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
 * Every STACKED key on this device, gone, and storage closed for the rest of
 * this session: for deleting the player's identity, after which the app
 * starts again. Closed first, so a save issued meanwhile (or state still in
 * memory) can't put a record back; opened again if the wipe fails. Throws,
 * so the player hears when it didn't work.
 */
export async function wipeAndClose(): Promise<void> {
  closed = true;
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
    await AsyncStorage.multiRemove(keys);
  } catch (err) {
    closed = false;
    throw err;
  }
}
