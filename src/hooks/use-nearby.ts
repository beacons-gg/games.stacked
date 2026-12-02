import { discoverRaids, type NearbyRaid } from '@/beacon/raids';
import { discoverStacks } from '@/beacon/stacks';
import { discoverCaches, readCache, subscribeCache, type NearbyCache } from '@/beacon/caches';
import { distanceMeters } from '@/world';
import { useCallback, useEffect, useRef, useState } from 'react';

/** At most this many nearby caches get live updates at once. */
const LIVE_LIMIT = 12;

/**
 * Caches around a point: read on open (and when the point or player changes),
 * then kept current live, so a card someone else claims shows up as gone.
 */
export function useNearbyCaches(center: { lat: number; lng: number } | null, myDid: string | null) {
  const [caches, setCaches] = useState<NearbyCache[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'offline'>('idle');
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    if (!center) return;
    const call = ++latest.current;
    setState('loading');
    try {
      const found = await discoverCaches(center, myDid);
      if (call === latest.current) {
        setCaches(found);
        setState('ready');
      }
    } catch {
      if (call === latest.current) setState('offline');
    }
    // center is compared by value so a re-created object doesn't refetch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center?.lat, center?.lng, myDid]);

  useEffect(() => {
    const t = setTimeout(refresh, 0);
    return () => clearTimeout(t);
  }, [refresh]);

  // Live stock: re-read just the cache that changed.
  const ids = caches.slice(0, LIVE_LIMIT).map((c) => c.id).join(',');
  useEffect(() => {
    if (!ids || !center) return;
    let cancelled = false;
    const stops: (() => void)[] = [];
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    for (const id of ids.split(',')) {
      subscribeCache(id, () => {
        clearTimeout(timers.get(id));
        timers.set(
          id,
          setTimeout(async () => {
            const view = await readCache(id, myDid).catch(() => null);
            if (!cancelled && view) setCaches((list) => list.map((c) => (c.id === id ? { ...view, distance: distanceMeters(center, view.location) } : c)));
          }, 200),
        );
      })
        .then((stop) => (cancelled ? stop() : stops.push(stop)))
        .catch(() => {});
    }
    return () => {
      cancelled = true;
      timers.forEach((t) => clearTimeout(t));
      stops.forEach((s) => s());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by the cache ids, not the list object
  }, [ids, myDid]);

  return { caches, state, refresh };
}

/**
 * One kind of thing found around a point: read when the point (or `key`,
 * what else the search depends on) changes, and on refresh. Newer reads win
 * over slower older ones.
 */
function useNearby<T>(center: { lat: number; lng: number } | null, discover: (center: { lat: number; lng: number }) => Promise<T[]>, key: string) {
  const [items, setItems] = useState<T[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'offline'>('idle');
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    if (!center) return;
    const call = ++latest.current;
    setState('loading');
    try {
      const found = await discover(center);
      if (call === latest.current) {
        setItems(found);
        setState('ready');
      }
    } catch {
      if (call === latest.current) setState('offline');
    }
    // center is compared by value so a re-created object doesn't refetch; `discover` changes only with `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center?.lat, center?.lng, key]);
  return { items, state, refresh };
}

/** Card stacks around a point, read when the point changes (refresh after a drop or a pickup). */
export function useNearbyStacks(center: { lat: number; lng: number } | null, myDid: string | null) {
  const { items, state, refresh } = useNearby(center, (c) => discoverStacks(c, myDid), myDid ?? '');
  return { stacks: items, state, refresh };
}

/** Raids still taking scores around a point. */
export function useNearbyRaids(center: { lat: number; lng: number } | null) {
  const { items, state, refresh } = useNearby<NearbyRaid>(center, (c) => discoverRaids(c), '');
  return { raids: items, state, refresh };
}
