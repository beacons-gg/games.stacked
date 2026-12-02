import { stackItems } from '@/beacon/stacks';
import { notifyNow, onNotificationTap, setupNotifications, syncReminders } from '@/notifications';
import { wonNote } from '@/notifications/plan';
import { checkShares, subscribeCardsWon } from '@/storage/shares';
import { useSettings } from '@/storage/settings';
import { variantCardName } from '@/utils/names';
import { router, usePathname, useRootNavigationState, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

/** How often an open app looks for cards won from the player's stacks (checkShares throttles to the same). */
const WATCH_MS = 5 * 60 * 1000;

/**
 * The app's notifications, for its whole life: reminders planned again on
 * launch, on every return and whenever they're switched on or off; a
 * notification whenever a dropped card's Dealer copy arrives (the player's
 * stacks are checked on every return and every few minutes while open), but
 * not on the Shared screen, which already shows it; and a tapped
 * notification opens its screen.
 */
export function useNotifications() {
  const { notifications } = useSettings();
  const pathname = usePathname();
  const onShared = useRef(false);
  useEffect(() => {
    onShared.current = pathname === '/shared';
  }, [pathname]);
  // A tap that launched the app waits until the router can navigate.
  const navReady = !!useRootNavigationState()?.key;

  useEffect(() => {
    setupNotifications().catch(() => {});
    const stopWon = subscribeCardsWon((won) => {
      if (!onShared.current) notifyNow(wonNote(won.map((s) => variantCardName(s.variant, s)))).catch(() => {});
    });
    const check = () => void checkShares(stackItems).catch(() => {});
    const timer = setInterval(() => AppState.currentState === 'active' && check(), WATCH_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      syncReminders().catch(() => {});
      check();
    });
    return () => {
      stopWon();
      clearInterval(timer);
      sub.remove();
    };
  }, []);

  useEffect(() => (navReady ? onNotificationTap((url) => router.push(url as Href)) : undefined), [navReady]);

  useEffect(() => {
    syncReminders().catch(() => {});
  }, [notifications]);
}
