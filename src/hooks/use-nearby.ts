import { discoverCaches, readCache, subscribeCache, type NearbyCache } from '@/beacon/caches';
import { discoverRaids, type NearbyRaid } from '@/beacon/raids';
import { discoverStacks, type NearbyStack } from '@/beacon/stacks';
import { distanceMeters } from '@/world';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

/** At most this many nearby caches get live updates at once. */
const LIVE_LIMIT = 12;

type Point = { lat: number; lng: number };

/**
 * One kind of thing found around a point: read when the point (or `key`,
 * what else the search depends on) changes, and each time the screen comes
 * back into view (after a claim, a drop, a pickup or a raid). Newer reads
 * win over slower older ones.
 */
function useNearby<T>(center: Point | null, discover: (center: Point) => Promise<T[]>, key: string) {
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

  useFocusEffect(
    useCallback(() => {
      const t = setTimeout(refresh, 0);
      return () => clearTimeout(t);
    }, [refresh]),
  );
  return { items, setItems, state };
}

/** Card stacks around a point. */
export function useNearbyStacks(center: Point | null, myDid: string | null) {
  const { items, state } = useNearby<NearbyStack>(center, (c) => discoverStacks(c, myDid), myDid ?? '');
  return { stacks: items, state };
}

/** Raids still on the clock around a point: each leaves the list as its time runs out. */
export function useNearbyRaids(center: Point | null) {
  const { items, setItems, state } = useNearby<NearbyRaid>(center, (c) => discoverRaids(c), '');
  useEffect(() => {
    if (!items.length) return;
    const next = Math.min(...items.map((r) => r.endsAt));
    const t = setTimeout(() => setItems((list) => list.filter((r) => r.endsAt > Date.now())), Math.max(0, next - Date.now()));
    return () => clearTimeout(t);
  }, [items, setItems]);
  return { raids: items, state };
}

/** Caches around a point, kept current live, so a card someone else claims shows up as gone. */
export function useNearbyCaches(center: Point | null, myDid: string | null) {
  const { items: caches, setItems: setCaches, state } = useNearby<NearbyCache>(center, (c) => discoverCaches(c, myDid), myDid ?? '');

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

  return { caches, state };
}
