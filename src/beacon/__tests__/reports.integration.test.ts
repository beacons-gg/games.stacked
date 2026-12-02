/**
 * Player reports against a real local Beacon server (1.5+). Skipped unless BEACON_TEST_SERVER is
 * set (see challenge.integration.test.ts).
 */
import { createWallet } from '@beaconsgg/identity';
import { describe, expect, it, vi } from 'vitest';

const mem = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => mem.get(k) ?? null,
    setItem: async (k: string, v: string) => void mem.set(k, v),
    removeItem: async (k: string) => void mem.delete(k),
  },
}));

const SERVER = process.env.BEACON_TEST_SERVER;
if (SERVER && !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(SERVER)) throw new Error(`BEACON_TEST_SERVER must be local, not ${SERVER}`);
if (SERVER) process.env.EXPO_PUBLIC_BEACON_SERVERS = SERVER;

describe.skipIf(!SERVER)('reports against a live Beacon server', async () => {
  const { reportPlayer, reportServers } = await import('../reports');

  it('the server takes reports, records one, and takes a second as an edit of the first', async () => {
    expect(await reportServers()).toEqual([SERVER!.replace(/\/+$/, '')]);
    const reporter = createWallet();
    const reported = createWallet().account.did;
    expect(await reportPlayer(reporter, reported, 'hate', 'Test report: an offensive name')).toEqual({ sent: 1, servers: 1, problem: null });
    expect(await reportPlayer(reporter, reported, 'harassment', '')).toEqual({ sent: 1, servers: 1, problem: null });
  });
});
