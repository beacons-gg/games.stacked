import { SPEED_WINDOW_MS, speedBetween, type StreetFix } from '@/world/street';
import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';

export type StreetLocationState = 'idle' | 'starting' | 'watching' | 'denied' | 'off' | 'error';

/**
 * Where the player is while Street Deal is open: a foreground-only watch that
 * starts when the screen is shown (if location was allowed before, or when the
 * player taps for it) and stops when it isn't. Positions stay in memory on the
 * phone and are never saved: Street Deal sends nothing anywhere.
 *
 * Development builds can also `walkTo` a point (tap a block, then "DEV: GO"),
 * to try the game from a desk.
 */
export function useStreetPosition(active: boolean) {
  const [fix, setFix] = useState<StreetFix | null>(null);
  const [state, setState] = useState<StreetLocationState>('idle');
  const sub = useRef<Location.LocationSubscription | null>(null);
  /** The screen is showing: a watch that finishes starting after it closed is dropped. */
  const live = useRef(false);
  /** The last fix that speed is measured from. */
  const from = useRef<StreetFix | null>(null);
  /** A walk started in a development build: GPS fixes are ignored while it's set. */
  const walking = useRef(false);

  const onFix = useCallback((p: Location.LocationObject) => {
    if (walking.current) return;
    const at = p.timestamp || Date.now();
    const here = { lat: p.coords.latitude, lng: p.coords.longitude };
    const accuracy = p.coords.accuracy ?? null;
    const prev = from.current;
    // Some phones report no speed (or -1): then it's worked out from an earlier fix.
    const reported = p.coords.speed !== null && p.coords.speed >= 0 ? p.coords.speed : null;
    const speed = reported ?? (prev ? speedBetween(prev, { ...here, accuracy, at }) : null);
    const next: StreetFix = { ...here, accuracy, speed, at };
    if (!prev || at - prev.at >= SPEED_WINDOW_MS) from.current = next;
    setFix(next);
  }, []);

  /** Start watching: asks for permission when `ask`, else only if it was given before. */
  const start = useCallback(
    async (ask: boolean) => {
      if (sub.current) return;
      try {
        const perm = ask ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
        if (perm.status !== 'granted') return setState(ask ? 'denied' : 'idle');
        if (!(await Location.hasServicesEnabledAsync())) return setState('off');
        setState('starting');
        const s = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 4, timeInterval: 2000 }, onFix, () => setState('error'));
        // The screen may have closed (or another start won) while the watch was starting.
        if (!live.current || sub.current) return s.remove();
        sub.current = s;
        setState('watching');
      } catch {
        setState('error');
      }
    },
    [onFix],
  );

  useEffect(() => {
    if (!active) return;
    live.current = true;
    // Only when location was allowed before: opening the screen never shows a permission prompt.
    Location.getForegroundPermissionsAsync()
      .then((p) => {
        if (p.status === 'granted' && live.current) start(false);
      })
      .catch(() => {});
    return () => {
      live.current = false;
      sub.current?.remove();
      sub.current = null;
      from.current = null;
      walking.current = false;
      // The player may move (or turn location off) while away: nothing is in reach until a new fix.
      setFix((f) => (f ? { ...f, stale: true } : f));
      setState('idle');
    };
  }, [active, start]);

  /** Development builds: stand at this point, as if the GPS said so. */
  const walkTo = useCallback((p: { lat: number; lng: number }) => {
    walking.current = true;
    setFix({ ...p, accuracy: 5, speed: 1.4, at: Date.now() });
    setState('watching');
  }, []);

  return { fix, state, locate: () => start(true), walkTo: __DEV__ ? walkTo : undefined };
}
