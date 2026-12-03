import { playSound } from '@/audio/sfx';
import type { ObjectiveDefinition } from '@/progress/objectives';
import { haptic } from '@/utils/haptics';
import { useCallback, useState } from 'react';

/** The cards chosen for the next hand, in the order they were tapped (the scoring order), at most `max`. */
export function useSelection(max: number) {
  const [selected, setSelected] = useState<string[]>([]);
  const toggle = useCallback(
    (id: string) => {
      const deselecting = selected.includes(id);
      if (!deselecting && selected.length >= max) return;
      // The limit is enforced again on the latest state: two taps in one frame can't exceed it.
      setSelected((sel) => (sel.includes(id) ? sel.filter((s) => s !== id) : sel.length < max ? [...sel, id] : sel));
      haptic.select();
      playSound(deselecting ? 'deselect' : 'select', 0.7);
    },
    [selected, max],
  );
  const clear = useCallback(() => setSelected([]), []);
  return { selected, setSelected, toggle, clear };
}

/** Objectives a hand or a run just completed, for a short toast each, oldest first. */
export function useObjectiveQueue() {
  const [queue, setQueue] = useState<ObjectiveDefinition[]>([]);
  const announce = useCallback((done: ObjectiveDefinition[]) => {
    if (done.length) setQueue((q) => [...q, ...done]);
  }, []);
  const dismiss = useCallback(() => setQueue((q) => q.slice(1)), []);
  return { queue, announce, dismiss };
}
