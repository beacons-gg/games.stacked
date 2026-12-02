import { createWallet } from '@beaconsgg/identity';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];
let publish: () => Promise<{ saved: number; servers: number }>;
let deleteKeys: () => Promise<void>;
vi.mock('../profiles', () => ({
  publishProfile: async (_w: unknown, change: { name: string; avatar: string | null }, retireDevice: boolean) => {
    calls.push(`publish:${JSON.stringify(change)}:${retireDevice}`);
    return publish();
  },
}));
vi.mock('../identity', () => ({ deleteLocalIdentity: () => deleteKeys() }));
vi.mock('@/storage/kv', () => ({ wipeAndClose: async () => void calls.push('storage') }));
vi.mock('@/notifications', () => ({ clearNotifications: async () => void calls.push('notifications') }));

const { deleteIdentity } = await import('../delete-identity');
const cleared = 'publish:{"name":"","avatar":null}:true';

describe('deleteIdentity', () => {
  beforeEach(() => {
    calls.length = 0;
    publish = async () => ({ saved: 2, servers: 2 });
    deleteKeys = async () => void calls.push('keys');
  });

  it('clears the profile and retires this device on the servers, then storage and notifications, then the keys', async () => {
    expect(await deleteIdentity(createWallet())).toBe('deleted');
    expect(calls).toEqual([cleared, 'storage', 'notifications', 'keys']);
  });

  it('deletes nothing when a server keeps the old profile, unless told to go ahead', async () => {
    publish = async () => ({ saved: 1, servers: 2 });
    expect(await deleteIdentity(createWallet())).toBe('unreachable');
    expect(calls).toEqual([cleared]);
    publish = async () => {
      throw new Error('NetworkError');
    };
    expect(await deleteIdentity(createWallet(), true)).toBe('deleted');
    expect(calls.slice(-3)).toEqual(['storage', 'notifications', 'keys']);
  });

  it('asks to unlock first when it cannot sign, unless told to go ahead', async () => {
    expect(await deleteIdentity(null)).toBe('locked');
    expect(calls).toEqual([]);
    expect(await deleteIdentity(null, true)).toBe('deleted');
    expect(calls).toEqual(['storage', 'notifications', 'keys']);
  });

  it('throws when the keys cannot be deleted, after storage', async () => {
    deleteKeys = async () => Promise.reject(new Error('keychain'));
    await expect(deleteIdentity(createWallet())).rejects.toThrow('keychain');
    expect(calls).toEqual([cleared, 'storage', 'notifications']);
  });
});
