import type { Wallet } from '@beaconsgg/identity';
import { clearAll } from '@/storage/kv';
import { restartApp } from '@/utils/restart';
import { deleteLocalIdentity } from './identity';
import { publishProfile } from './profiles';

/**
 * Delete the player's identity (App Store guideline 5.1.1(v)). A Beacon
 * identity is a key, not an account, so there's no account record to remove:
 * what we hold is the public profile, so its name and avatar are cleared on
 * every server (handles and services other Beacon games added stay theirs).
 * Then everything STACKED keeps on this device goes, then the keys (in that
 * order, so a failure leaves an identity that can try again, never records
 * without one), and the app starts again as on a first launch. If it can't
 * restart itself, it still resolves 'deleted' and the player reopens it.
 *
 * `wallet` is null when it can't sign (a locked browser identity). When the
 * servers can't all be cleared nothing is deleted and it says why, unless
 * `evenIfNotCleared`. Throws if deleting on the device fails.
 */
export async function deleteIdentity(wallet: Wallet | null, evenIfNotCleared = false): Promise<'deleted' | 'unreachable' | 'locked'> {
  if (wallet) {
    const r = await publishProfile(wallet, { name: '', avatar: null }).catch(() => null);
    if (!evenIfNotCleared && (!r || r.saved < r.servers)) return 'unreachable';
  } else if (!evenIfNotCleared) return 'locked';
  await clearAll();
  await deleteLocalIdentity();
  await restartApp().catch(() => {});
  return 'deleted';
}
