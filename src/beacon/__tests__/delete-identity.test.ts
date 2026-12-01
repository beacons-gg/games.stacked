import { createWallet } from '@beaconsgg/identity';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];
let publish: () => Promise<{ saved: number; servers: number }>;
let deleteKeys: () => Promise<void>;
let restart: () => Promise<void>;
vi.mock('../profiles', () => ({
  publishProfile: async (_w: unknown, change: { name: string; avatar: string | null }) => {
    calls.push(`publish:${JSON.stringify(change)}`);
    return publish();
  },
}));
vi.mock('../identity', () => ({ deleteLocalIdentity: () => deleteKeys() }));
vi.mock('@/storage/kv', () => ({ clearAll: async () => void calls.push('storage') }));
vi.mock('@/utils/restart', () => ({ restartApp: () => restart() }));

const { deleteIdentity } = await import('../delete-identity');

describe('deleteIdentity', () => {
  beforeEach(() => {
    calls.length = 0;
    publish = async () => ({ saved: 2, servers: 2 });
    deleteKeys = async () => void calls.push('keys');
    restart = async () => void calls.push('restart');
  });

  it('clears the profile on the servers, then the keys and storage, then restarts', async () => {
    expect(await deleteIdentity(createWallet())).toBe('deleted');
    expect(calls).toEqual(['publish:{"name":"","avatar":null}', 'keys', 'storage', 'restart']);
  });

  it('deletes nothing when a server keeps the old profile, unless told to go ahead', async () => {
    publish = async () => ({ saved: 1, servers: 2 });
    expect(await deleteIdentity(createWallet())).toBe('unreachable');
    expect(calls).toEqual(['publish:{"name":"","avatar":null}']);
    publish = async () => {
      throw new Error('NetworkError');
    };
    expect(await deleteIdentity(createWallet(), true)).toBe('deleted');
    expect(calls.slice(-3)).toEqual(['keys', 'storage', 'restart']);
  });

  it('asks to unlock first when it cannot sign, unless told to go ahead', async () => {
    expect(await deleteIdentity(null)).toBe('locked');
    expect(calls).toEqual([]);
    expect(await deleteIdentity(null, true)).toBe('deleted');
    expect(calls).toEqual(['keys', 'storage', 'restart']);
  });

  it('still reports deleted when the app cannot restart itself', async () => {
    restart = async () => Promise.reject(new Error('updates disabled'));
    expect(await deleteIdentity(createWallet())).toBe('deleted');
  });

  it('stops before clearing storage or restarting when the device delete fails', async () => {
    deleteKeys = async () => Promise.reject(new Error('keychain'));
    await expect(deleteIdentity(createWallet())).rejects.toThrow('keychain');
    expect(calls).toEqual(['publish:{"name":"","avatar":null}']);
  });
});
