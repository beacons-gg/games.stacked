import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useOnForeground } from './use-foreground';

/**
 * The time, for a countdown on screen: read when the screen is shown or the
 * app comes back, then every `everyMs` while the screen is shown. It stops at
 * `until` (a raid's end), when there's nothing left to count.
 */
export function useNow(everyMs: number, until?: number): number {
  const [now, setNow] = useState(() => Date.now());
  useOnForeground(() => setNow(Date.now()));
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      if (until !== undefined && until <= Date.now()) return;
      const timer = setInterval(() => {
        const at = Date.now();
        setNow(at);
        if (until !== undefined && at >= until) clearInterval(timer);
      }, everyMs);
      return () => clearInterval(timer);
    }, [everyMs, until]),
  );
  return now;
}
