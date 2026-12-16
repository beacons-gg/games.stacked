import { readJson, serialQueue, writeJson } from './kv';

/**
 * The challenge payouts this device has shown (`payoutKeys`), so each goal's
 * payout opens on its own only once. Marked by the payout screen itself,
 * however it was opened.
 */
const KEY = 'payouts-seen';
const queue = serialQueue();

/** Whether any of these payouts hasn't been shown yet. */
export async function anyUnseenPayout(keys: readonly string[]): Promise<boolean> {
  const seen = await readJson<string[]>(KEY, []);
  return keys.some((k) => !seen.includes(k));
}

export function markPayoutsSeen(keys: readonly string[]): Promise<void> {
  return queue(async () => {
    const seen = await readJson<string[]>(KEY, []);
    const fresh = keys.filter((k) => !seen.includes(k));
    if (fresh.length) await writeJson(KEY, [...seen, ...fresh]);
  });
}
