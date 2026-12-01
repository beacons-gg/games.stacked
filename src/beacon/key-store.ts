import type { SecureKeyStore } from '@beaconsgg/client-sdk';
import * as SecureStore from 'expo-secure-store';

/** Native: the player's keys live in the platform keychain / keystore. */
export const platformKeyStore: SecureKeyStore = {
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  deleteItem: (key) => SecureStore.deleteItemAsync(key),
};

export const usesPassphraseVault = false;
