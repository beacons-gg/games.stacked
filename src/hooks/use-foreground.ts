import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

/** Runs `onForeground` whenever the app comes back to the foreground (not at launch). Always the latest callback. */
export function useOnForeground(onForeground: () => void) {
  const latest = useRef(onForeground);
  useEffect(() => {
    latest.current = onForeground;
  });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => state === 'active' && latest.current());
    return () => sub.remove();
  }, []);
}
