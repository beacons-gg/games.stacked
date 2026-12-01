import {
  deleteWallet,
  importWalletFromPhrase,
  isWrongPassphrase,
  loadOrCreateWallet,
  loadWallet,
  passphraseVault,
  revealRecoveryPhrase,
} from '@beaconsgg/client-sdk';
import type { Wallet } from '@beaconsgg/identity';
import { platformKeyStore, usesPassphraseVault } from './key-store';
import { normalizePhrase } from './phrase';

/**
 * The player's Beacon identity, behind one interface on every platform.
 *
 * - Native: keys in the platform keychain/keystore; no prompt, ever.
 * - Web: the SDK's passphrase vault. Each page load starts `locked` and the
 *   player unlocks with their passphrase, which mints a 7-day session key.
 *
 * STACKED never invents its own identity system: this is Beacon's.
 */
export type IdentityStatus = 'none' | 'locked' | 'ready' | 'unsupported';

const VAULT_KEY = 'stacked.beacon.vault';
/** Re-unlock this long before the session key expires, instead of hitting `badsig`. */
const EXPIRY_MARGIN_MS = 10 * 60 * 1000;

const vault = () => passphraseVault({ store: platformKeyStore, key: VAULT_KEY });

export const identityNeedsPassphrase = usesPassphraseVault;

export async function probeIdentity(): Promise<{ status: IdentityStatus; wallet: Wallet | null }> {
  if (!usesPassphraseVault) {
    const wallet = await loadWallet(platformKeyStore);
    return wallet ? { status: 'ready', wallet } : { status: 'none', wallet: null };
  }
  if (!globalThis.crypto?.subtle) return { status: 'unsupported', wallet: null };
  return { status: (await vault().hasSaved()) ? 'locked' : 'none', wallet: null };
}

/** Native only: create (or load) the device identity. */
export function createNativeIdentity(): Promise<Wallet> {
  return loadOrCreateWallet(platformKeyStore);
}

/** Web: create a new identity; the recovery phrase is shown once and never again. */
export function createVaultIdentity(passphrase: string) {
  return vault().create(passphrase);
}

export async function unlockVaultIdentity(passphrase: string): Promise<{ wallet: Wallet | null; wrongPassphrase: boolean }> {
  try {
    return { wallet: await vault().unlock(passphrase), wrongPassphrase: false };
  } catch (err) {
    if (isWrongPassphrase(err)) return { wallet: null, wrongPassphrase: true };
    throw err;
  }
}

export function importVaultIdentity(mnemonic: string, passphrase: string) {
  return vault().importPhrase(normalizePhrase(mnemonic), passphrase);
}

/** Native: replace this device's identity with the one from a recovery phrase. */
export function restoreNativeIdentity(mnemonic: string): Promise<Wallet> {
  return importWalletFromPhrase(normalizePhrase(mnemonic), platformKeyStore);
}

/** Native: this device's recovery phrase, for a backup. Never send or log it. */
export function revealNativePhrase(): Promise<string | null> {
  return revealRecoveryPhrase(platformKeyStore);
}

/**
 * Delete the identity from this device: the keys (native) or the encrypted
 * recovery phrase (web). Only the player's own copy of the phrase brings it back.
 */
export function deleteLocalIdentity(): Promise<void> {
  return usesPassphraseVault ? vault().forget() : deleteWallet(platformKeyStore);
}

/** True when a session key is about to expire and the player must unlock again. */
export function sessionExpiring(wallet: Wallet, now = Date.now()): boolean {
  const expires = wallet.auth.expires ? Date.parse(wallet.auth.expires) : null;
  return expires !== null && expires - now < EXPIRY_MARGIN_MS;
}
