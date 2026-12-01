import fs from 'node:fs';
import path from 'node:path';
import { loadOrCreateWallet, type SecureKeyStore } from '@beaconsgg/client-sdk';

/**
 * The operator identity for a server: it signs challenge rooms, caches, every
 * reward card and cache QR code, and its DID is what clients trust
 * (EXPO_PUBLIC_STACKED_TRUSTED_MINTERS). Kept per server in
 * tools/beacon-local/operator.<host>.local.json (gitignored) or wherever
 * STACKED_OPERATOR_KEY_FILE points. Back it up for a public server.
 */
export function keyFileFor(serverUrl: string): string {
  if (process.env.STACKED_OPERATOR_KEY_FILE) return path.resolve(process.env.STACKED_OPERATOR_KEY_FILE);
  const host = new URL(serverUrl).host.replace(/[^a-z0-9.-]/gi, '_');
  return path.resolve(__dirname, `../../tools/beacon-local/operator.${host}.local.json`);
}

function fileKeyStore(file: string): SecureKeyStore {
  const read = (): Record<string, string> => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});
  const write = (data: Record<string, string>) => fs.writeFileSync(file, JSON.stringify(data, null, 2), { mode: 0o600 });
  return {
    getItem: async (k) => read()[k] ?? null,
    setItem: async (k, v) => write({ ...read(), [k]: v }),
    deleteItem: async (k) => {
      const d = read();
      delete d[k];
      write(d);
    },
  };
}

export const isLocalServer = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(url);

/**
 * Load the operator for a server. For a non-local server it never silently
 * creates a new key (that would orphan every reward already minted): pass
 * --new-operator to do that on purpose.
 */
export async function loadOperator(serverUrl: string) {
  const keyFile = keyFileFor(serverUrl);
  if (!fs.existsSync(keyFile) && !isLocalServer(serverUrl) && !process.argv.includes('--new-operator')) {
    throw new Error(
      `No operator key at ${keyFile}. Restore your backup (or set STACKED_OPERATOR_KEY_FILE), ` +
        'or pass --new-operator to create a new one (its DID must then replace EXPO_PUBLIC_STACKED_TRUSTED_MINTERS).',
    );
  }
  return { operator: await loadOrCreateWallet(fileKeyStore(keyFile)), keyFile };
}
