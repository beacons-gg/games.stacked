import { cachedProfile, getProfile, subscribeProfiles, type PlayerProfile } from '@/beacon/profiles';
import { playerNickname } from '@/world';
import { useEffect, useSyncExternalStore } from 'react';

/** Your own profile is re-checked this often (another Beacon game may have changed it). */
export const OWN_PROFILE_MAX_AGE = 10 * 60 * 1000;

/**
 * A player's public profile, from the cache at once and refreshed from the
 * servers in the background: undefined until the first lookup finishes, null
 * if they have none.
 */
export function usePlayerProfile(did: string | null | undefined, maxAgeMs?: number): PlayerProfile | null | undefined {
  const profile = useSyncExternalStore(
    subscribeProfiles,
    () => (did ? cachedProfile(did) : undefined),
    () => undefined,
  );
  useEffect(() => {
    if (did) getProfile(did, maxAgeMs);
  }, [did, maxAgeMs]);
  return profile;
}

/** The name to show: the one they chose, or their generated nickname. */
export function playerName(did: string, profile: PlayerProfile | null | undefined): string {
  return profile?.name ?? playerNickname(did);
}
