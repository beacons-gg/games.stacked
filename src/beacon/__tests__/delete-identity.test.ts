import { createWallet } from '@beaconsgg/identity';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];
let publish: () => Promise<{ status: string }>;
let deleteKeys: () => Promise<void>;
let backupsDeleted: () => Promise<boolean>;
vi.mock('@/backup/sync', () => ({
  deleteBackups: async () => {
    calls.push('backups');
    return backupsDeleted();
  },
  resumeBackup: () => void calls.push('resume'),
}));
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
    publish = async () => ({ status: 'published' });
    deleteKeys = async () => void calls.push('keys');
    backupsDeleted = async () => true;
  });

  it('deletes the backup, clears the profile and retires this device on the servers, then storage and notifications, then the keys', async () => {
    expect(await deleteIdentity(createWallet())).toBe('deleted');
    expect(calls).toEqual(['backups', cleared, 'storage', 'notifications', 'keys']);
  });

  it('changes nothing when a server keeps the backup, unless told to go ahead', async () => {
    backupsDeleted = async () => false;
    expect(await deleteIdentity(createWallet())).toBe('unreachable');
    expect(calls).toEqual(['backups', 'resume']);
    expect(await deleteIdentity(createWallet(), true)).toBe('deleted');
    expect(calls.slice(-4)).toEqual([cleared, 'storage', 'notifications', 'keys']);
  });

  it('deletes nothing when a server keeps the old profile, unless told to go ahead', async () => {
    publish = async () => ({ status: 'partial' });
    expect(await deleteIdentity(createWallet())).toBe('unreachable');
    expect(calls).toEqual(['backups', cleared, 'resume']);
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
    expect(calls).toEqual(['backups', cleared, 'storage', 'notifications']);
  });
});
