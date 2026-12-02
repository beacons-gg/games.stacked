import { clearPermissionIfRevoked, notifyNow, onNotificationTap, setupNotifications, syncReminders } from '@/notifications';
import { wonNote } from '@/notifications/plan';
import { subscribePackOpened } from '@/storage/daily';
import { useSettings } from '@/storage/settings';
import { subscribeCardsWon } from '@/storage/shares';
import { variantCardName } from '@/utils/names';
import { router, usePathname, useRootNavigationState, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useOnForeground } from './use-foreground';

/**
 * The app's notifications, for its whole life: reminders planned again on
 * launch, on every return, when a pack is opened and when they're switched
 * on or off; a notification whenever a dropped card's Dealer copy arrives;
 * and a tapped notification opens its screen. None shows as a banner for the
 * screen the player is already on.
 */
export function useNotifications() {
  const { notifications } = useSettings();
  const pathname = usePathname();
  const path = useRef(pathname);
  useEffect(() => {
    path.current = pathname;
  }, [pathname]);
  // A tap that launched the app waits until the router can navigate.
  const navReady = !!useRootNavigationState()?.key;

  useEffect(() => {
    setupNotifications(() => path.current).catch(() => {});
    const stopWon = subscribeCardsWon((won) => void notifyNow(wonNote(won.map((s) => variantCardName(s.variant, s)))).catch(() => {}));
    const stopPack = subscribePackOpened(() => void syncReminders().catch(() => {}));
    return () => {
      stopWon();
      stopPack();
    };
  }, []);

  useOnForeground(() => {
    // Turned off in the system's Settings while away: off here too, so the toggle tells the truth.
    clearPermissionIfRevoked()
      .then(() => syncReminders())
      .catch(() => {});
  });

  useEffect(() => (navReady ? onNotificationTap((url) => router.push(url as Href)) : undefined), [navReady]);

  // Not before the saved setting is known (null): then once, and again whenever it's switched.
  useEffect(() => {
    if (notifications !== null) syncReminders().catch(() => {});
  }, [notifications]);
}
