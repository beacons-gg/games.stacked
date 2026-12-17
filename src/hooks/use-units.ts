import { useCallback } from 'react';
import { useDistanceUnit } from '@/storage/settings';
import { formatDistance } from '@/world';

/** formatDistance in the player's unit (You tab → Distances in km); screens that use it redraw when it changes. */
export function useFormatDistance(): (meters: number) => string {
  const unit = useDistanceUnit();
  return useCallback((meters: number) => formatDistance(meters, unit), [unit]);
}
