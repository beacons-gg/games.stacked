import { lastIdentityDid, useBeacon } from '@/hooks/use-beacon';
import { useEffect, useState } from 'react';

/**
 * The player's identity (DID), to read their part of the shared world: the
 * wallet's, or while a web identity is locked, the one this browser last used
 * (public, so their runs and cards show before they unlock). Null with no
 * identity; undefined until it's known. Looks the identity up if nothing has yet.
 */
export function usePlayerDid(): string | null | undefined {
  const beacon = useBeacon();
  const [last, setLast] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    beacon.probe();
  }, [beacon]);
  const locked = beacon.status === 'locked';
  useEffect(() => {
    if (locked) lastIdentityDid().then(setLast);
  }, [locked]);
  if (beacon.wallet) return beacon.wallet.account.did;
  if (beacon.status === 'unknown' || beacon.status === 'working') return undefined;
  return locked ? last : null;
}
