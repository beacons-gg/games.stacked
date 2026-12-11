import { registryOf, selectAppDataServers, serverRegistryReducer, serversWithCapability, type ServerEntry } from '@beaconsgg/client-sdk';
import { profileAppDataServers, type Wallet } from '@beaconsgg/identity';
import type { ProfileDoc } from '@beaconsgg/protocol-types';
import { readJson, writeJson } from '@/storage/kv';
import { WORLD_CONFIG } from '@/world/config';

/** The servers that keep an identity's backup, as this phone knows them. `published`: the player's profile says the same. */
export interface BackupChoice {
  did: string;
  /** `[]`: backup is off. */
  servers: string[];
  published: boolean;
}

export const CHOICE_KEY = 'backup-servers';

/** The choice for `did`: one made for another identity doesn't count. */
export const loadBackupChoice = async (did: string): Promise<BackupChoice | null> => {
  const choice = await readJson<BackupChoice | null>(CHOICE_KEY, null);
  return choice?.did === did ? choice : null;
};
export const saveBackupChoice = (choice: BackupChoice): Promise<void> => writeJson(CHOICE_KEY, choice);

/** Where backups go until the player chooses: the World's servers that keep app data, at most two. */
export const defaultBackupServers = (world: readonly ServerEntry[]): string[] => serversWithCapability(registryOf(world), 'appdata').slice(0, 2);

/** The servers the player's own profile names for STACKED's backup, or null when it names none (or can't be read). */
export function profileBackupServers(wallet: Wallet, profile: ProfileDoc | null): string[] | null {
  if (!profile) return null;
  try {
    return profileAppDataServers(wallet.account, profile, WORLD_CONFIG.game);
  } catch {
    return null;
  }
}

/**
 * Which servers keep the backup, and whether the profile has to be told. A
 * change made on this phone and not yet published wins; then the profile's
 * list (another device may have changed it); then the last list known; then
 * the default.
 */
export function resolveBackupServers(choice: Pick<BackupChoice, 'servers' | 'published'> | null, inProfile: string[] | null, defaults: string[]): { servers: string[]; publish: boolean } {
  if (choice && !choice.published) return { servers: choice.servers, publish: true };
  if (inProfile) return { servers: inProfile, publish: false };
  if (choice) return { servers: choice.servers, publish: false };
  return { servers: defaults, publish: defaults.length > 0 };
}

/** The entries to sync with. A chosen server that can't be used now stays in: the sync reports it, rather than taking it as having no save. */
export const backupEntries = (world: ServerEntry[], origins: readonly string[]): ServerEntry[] =>
  selectAppDataServers(serverRegistryReducer(registryOf(world), { type: 'setAppData', origins }));
