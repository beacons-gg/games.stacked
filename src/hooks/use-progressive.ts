import { useEffect, useState } from 'react';

/**
 * How many items of a long grid to draw now: the first `first` at once, then
 * `step` more each frame until all `total` are in. A view with hundreds of
 * cards shows its top straight away instead of freezing the tap that opened
 * it. Starts over when `key` (the view being shown) changes.
 */
export function useProgressive(key: string, total: number, first = 40, step = 80): number {
  const [state, setState] = useState({ key, n: first });
  // A new view starts over (set while rendering, so it never draws the old count): coming back to a view draws its top first again.
  if (state.key !== key) setState({ key, n: first });
  const n = state.key === key ? state.n : first;
  useEffect(() => {
    if (n >= total) return;
    const id = requestAnimationFrame(() => setState({ key, n: n + step }));
    return () => cancelAnimationFrame(id);
  }, [key, n, total, step]);
  return Math.min(n, total);
}
