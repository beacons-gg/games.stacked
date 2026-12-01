import { restartApp } from '@/utils/restart';
import * as Updates from 'expo-updates';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

/** Don't ask the update server more often than this when the app returns to the foreground. */
const FOREGROUND_CHECK_INTERVAL_MS = 30 * 60 * 1000;

/**
 * Over-the-air updates (EAS Update). The app checks on every cold launch
 * (expo-updates default); this also checks when it comes back to the
 * foreground, so testers who never fully close the app still get fixes.
 * A downloaded update is never applied mid-game: `useUpdateReady` lets the
 * home screen offer a restart. No-op in development and on web.
 */
export function useOtaForegroundCheck() {
  const lastCheck = useRef(0);
  useEffect(() => {
    if (!Updates.isEnabled || __DEV__) return;
    lastCheck.current = Date.now(); // the launch check just ran
    const sub = AppState.addEventListener('change', async (state) => {
      if (state !== 'active' || Date.now() - lastCheck.current < FOREGROUND_CHECK_INTERVAL_MS) return;
      lastCheck.current = Date.now();
      try {
        const result = await Updates.checkForUpdateAsync();
        if (result.isAvailable) await Updates.fetchUpdateAsync();
      } catch {
        // Offline or rate limited: try again next time.
      }
    });
    return () => sub.remove();
  }, []);
}

export function useUpdateReady(): { ready: boolean; restart: () => void } {
  const { isUpdatePending } = Updates.useUpdates();
  return { ready: Updates.isEnabled && isUpdatePending, restart: () => void restartApp() };
}

/**
 * The release an update was published as (`v1.0.3`), baked into the bundle by the release
 * workflow (.github/workflows/release.yml). Absent in a store build's own bundle and in updates
 * published by hand.
 */
const RELEASE_TAG = process.env.EXPO_PUBLIC_RELEASE_TAG;

/** A short line for bug reports: version · channel · which update is running, and its release. */
export function buildLabel(appVersion: string | undefined): string {
  const parts = [`v${appVersion ?? '?'}`];
  if (Updates.isEnabled) {
    if (Updates.channel) parts.push(Updates.channel);
    if (Updates.isEmbeddedLaunch || !Updates.updateId) parts.push('built-in');
    else parts.push(`update ${Updates.updateId.slice(0, 8)}${RELEASE_TAG ? ` (${RELEASE_TAG})` : ''}`);
  } else {
    parts.push(__DEV__ ? 'dev' : 'web');
  }
  return parts.join(' · ');
}
