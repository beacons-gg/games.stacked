/**
 * Profiles against a real local Beacon server. Skipped unless BEACON_TEST_SERVER is set
 * (see challenge.integration.test.ts).
 */
import { createDevice, authorizeDevice, createWallet } from '@beaconsgg/identity';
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

describe.skipIf(!SERVER)('profiles against a live Beacon server', async () => {
  const { getProfile, publishProfile } = await import('../profiles');

  it('a phone publishes a name and emoji; a browser session of the same identity finds and edits it', async () => {
    const phone = createWallet();
    const did = phone.account.did;
    expect(await getProfile(did, 0)).toBeNull();

    const first = await publishProfile(phone, { name: 'Test Zoe', avatar: 'emoji:🦊' });
    expect(first.saved).toBe(1);
    expect(await getProfile(did, 0)).toMatchObject({ name: 'Test Zoe', emoji: '🦊', version: 1 });

    const device = createDevice();
    const session = { account: phone.account, device, auth: authorizeDevice(phone.account, device.did, { expires: new Date(Date.now() + 3_600_000).toISOString() }) };
    const second = await publishProfile(session, { name: 'Test Zoe 2', avatar: null });
    expect(second.saved).toBe(1);
    expect(await getProfile(did, 0)).toMatchObject({ name: 'Test Zoe 2', emoji: null, version: 2 });
  });
});
