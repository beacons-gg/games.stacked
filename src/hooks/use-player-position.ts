import { loadArea, saveArea } from '@/location/area';
import { useCallback, useEffect, useState } from 'react';

type Point = { lat: number; lng: number };

/**
 * Where the player last was, if they've shared it (the area saved on this
 * device, about 100 m), to say how far things are. `remember` keeps a new
 * position from a location check, on this screen and for the next.
 */
export function usePlayerPosition() {
  const [you, setYou] = useState<Point | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadArea().then((a) => !cancelled && a?.fromDevice && setYou((now) => now ?? { lat: a.lat, lng: a.lng }));
    return () => {
      cancelled = true;
    };
  }, []);
  const remember = useCallback(async (p: Point) => {
    await saveArea(p.lat, p.lng);
    setYou({ lat: p.lat, lng: p.lng });
  }, []);
  return { you, remember };
}
