import { cachedProfile, getProfile, subscribeProfiles, type PlayerProfile } from '@/beacon/profiles';
import { useBlockedPlayers } from '@/storage/blocked';
import { playerNickname } from '@/world';
import { useEffect, useSyncExternalStore } from 'react';

/** Your own profile is re-checked this often (another Beacon game may have changed it). */
export const OWN_PROFILE_MAX_AGE = 10 * 60 * 1000;

/**
 * A player's public profile, from the cache at once and refreshed from the
 * servers in the background: undefined until the first lookup finishes, null
 * if they have none. `own`: the player's own (see getProfile).
 */
export function usePlayerProfile(did: string | null | undefined, maxAgeMs?: number, own = false): PlayerProfile | null | undefined {
  const profile = useSyncExternalStore(
    subscribeProfiles,
    () => (did ? cachedProfile(did) : undefined),
    () => undefined,
  );
  useEffect(() => {
    if (did) getProfile(did, maxAgeMs, own);
  }, [did, maxAgeMs, own]);
  return profile;
}

/** The name to show: the one they chose, or their generated nickname. */
export function playerName(did: string, profile: PlayerProfile | null | undefined): string {
  return profile?.name ?? playerNickname(did);
}

/**
 * A player as STACKED shows them, the one place that decides it. Another
 * player who's blocked shows only as their generated nickname, and other
 * players' photos aren't shown (STACKED can't check a photo, so only their
 * emoji avatars show). `self`: the player themselves, shown as they are.
 */
export function useShownPlayer(did: string, self = false): { profile: PlayerProfile | null | undefined; name: string; blocked: boolean } {
  const blocked = useBlockedPlayers().includes(did) && !self;
  const profile = usePlayerProfile(did);
  const shown = self ? profile : blocked ? null : profile?.imageUrl ? { ...profile, imageUrl: null } : profile;
  return { profile: shown, name: playerName(did, shown), blocked };
}
