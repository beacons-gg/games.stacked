import { loadSettings } from '@/storage/settings';
import { todaysPack } from '@/storage/daily';
import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';
import { planReminders, type Reminder } from './plan';

/**
 * Local notifications: scheduled on this phone, never pushed from a server,
 * so nothing about them leaves the device. Off until the player turns them
 * on (after opening a pack, or from Home). What and when: plan.ts.
 */
export const notificationsSupported = true;

const CHANNEL = 'reminders';
const IDS: Reminder['id'][] = ['pack-ready', 'new-goals'];

/** Once per launch: show notifications while the app is open, and Android's channel (it must exist before asking). */
export async function setupNotifications(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Reminders', importance: Notifications.AndroidImportance.DEFAULT });
  }
}

async function granted(): Promise<boolean> {
  const p = await Notifications.getPermissionsAsync();
  return p.granted || p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

/**
 * Ask for permission. False when the player says no; when they said no
 * before, the system won't ask again, so this opens STACKED's settings.
 */
export async function askPermission(): Promise<boolean> {
  if (await granted()) return true;
  const p = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  if (p.granted) return true;
  if (!p.canAskAgain) await Linking.openSettings().catch(() => {});
  return false;
}

/** Schedule the reminders as they should be now, or clear them when notifications are off. */
export async function syncReminders(now = Date.now()): Promise<void> {
  await Promise.all(IDS.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
  if (!(await loadSettings()).notifications || !(await granted())) return;
  const pack = await todaysPack(now);
  for (const r of planReminders({ now, packReadyAt: pack.claimed ? pack.readyAt : 0 })) {
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: { title: r.title, body: r.body, data: { url: r.url } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
    });
  }
}

/** Every scheduled reminder gone: for when the player deletes their identity. */
export async function clearNotifications(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/** Show a notification now (the app may be open: the handler above shows it as a banner). */
export async function notifyNow(note: { title: string; body: string; url: string }): Promise<void> {
  if (!(await loadSettings()).notifications || !(await granted())) return;
  await Notifications.scheduleNotificationAsync({ content: { title: note.title, body: note.body, data: { url: note.url } }, trigger: null });
}

/** Where a tapped notification goes: the launch that a tap started, then every tap after. */
export function onNotificationTap(open: (url: string) => void): () => void {
  const urlOf = (r: Notifications.NotificationResponse | null) => {
    const url = r?.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER ? r.notification.request.content.data?.url : null;
    return typeof url === 'string' ? url : null;
  };
  const first = urlOf(Notifications.getLastNotificationResponse());
  if (first) open(first);
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    const url = urlOf(r);
    if (url) open(url);
  });
  return () => sub.remove();
}
