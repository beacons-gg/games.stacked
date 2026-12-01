import type { SecureKeyStore } from '@beaconsgg/client-sdk';

/**
 * Web: there is no secure storage, so this only ever holds the passphrase
 * vault's *encrypted* recovery phrase (see passphraseVault). Never put a raw
 * key in here.
 */
export const platformKeyStore: SecureKeyStore = {
  getItem: async (key) => globalThis.localStorage?.getItem(key) ?? null,
  setItem: async (key, value) => globalThis.localStorage?.setItem(key, value),
  deleteItem: async (key) => globalThis.localStorage?.removeItem(key),
};

export const usesPassphraseVault = true;
