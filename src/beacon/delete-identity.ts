import type { Wallet } from '@beaconsgg/identity';
import { deleteBackups, resumeBackup } from '@/backup/sync';
import { clearNotifications } from '@/notifications';
import { wipeAndClose } from '@/storage/kv';
import { deleteLocalIdentity } from './identity';
import { publishProfile } from './profiles';

export type DeleteResult = 'deleted' | 'unreachable' | 'locked';

/**
 * Delete the player's identity (App Store guideline 5.1.1(v)). A Beacon
 * identity is a key, not an account, so there's no account record to remove:
 * what we hold is the public profile and the card backup: the backup is
 * deleted on every server that keeps it, then the profile's name and avatar are cleared on
 * every server and this device is listed as revoked (handles and services
 * other Beacon games added stay theirs). Then everything STACKED keeps on
 * this device goes (storage, then its notifications), then the keys: in that order, so a failure leaves an
 * identity that can try again, never records without one. The caller
 * restarts the app.
 *
 * `wallet` is null when it can't sign (a locked browser identity). When the
 * servers can't all be cleared nothing is deleted and it says why, unless
 * `evenIfNotCleared`. Throws if deleting on the device fails.
 */
export async function deleteIdentity(wallet: Wallet | null, evenIfNotCleared = false): Promise<DeleteResult> {
  if (wallet) {
    // The backup first: the profile names its servers, so the profile changes last.
    const backups = await deleteBackups(wallet).catch(() => false);
    const profile = (backups || evenIfNotCleared) && (await publishProfile(wallet, { name: '', avatar: null }, true).catch(() => null))?.status === 'published';
    if (!(backups && profile) && !evenIfNotCleared) {
      resumeBackup();
      return 'unreachable';
    }
  } else if (!evenIfNotCleared) return 'locked';
  await wipeAndClose().catch((err: unknown) => {
    resumeBackup();
    throw err;
  });
  await clearNotifications().catch(() => {});
  await deleteLocalIdentity();
  return 'deleted';
}
