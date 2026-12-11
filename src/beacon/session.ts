import type { Wallet } from '@beaconsgg/identity';

/** Re-unlock this long before the session key expires, instead of hitting `badsig`. */
const EXPIRY_MARGIN_MS = 10 * 60 * 1000;

/** True when a session key is about to expire and the player must unlock again. */
export function sessionExpiring(wallet: Wallet, now = Date.now()): boolean {
  const expires = wallet.auth.expires ? Date.parse(wallet.auth.expires) : null;
  return expires !== null && expires - now < EXPIRY_MARGIN_MS;
}
