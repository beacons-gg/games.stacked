import { serialQueue } from '@/storage/kv';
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

/** Whether the system lets STACKED show notifications (the player can change it in Settings at any time). */
export async function permissionGranted(): Promise<boolean> {
  const p = await Notifications.getPermissionsAsync();
  return p.granted || p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

/**
 * Ask for permission. False when the player says no; when they said no
 * before, the system won't ask again, so this opens STACKED's settings.
 */
export async function askPermission(): Promise<boolean> {
  if (await permissionGranted()) return true;
  const p = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  if (p.granted) return true;
  if (!p.canAskAgain) await Linking.openSettings().catch(() => {});
  return false;
}

async function allowed(): Promise<boolean> {
  return !!(await loadSettings()).notifications && (await permissionGranted());
}

/** One sync at a time, so one that started earlier can't schedule after a later one cleared them. */
const serial = serialQueue();

/** Schedule the reminders as they should be now, or clear them when notifications are off. */
export function syncReminders(now = Date.now()): Promise<void> {
  return serial(async () => {
    await Promise.all(IDS.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
    if (!(await allowed())) return;
    const pack = await todaysPack(now);
    for (const r of planReminders({ now, packReadyAt: pack.claimed ? pack.readyAt : 0 })) {
      await Notifications.scheduleNotificationAsync({
        identifier: r.id,
        content: { title: r.title, body: r.body, data: { url: r.url } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
      });
    }
  });
}

/** Every notification gone, scheduled and shown: for when the player deletes their identity. */
export async function clearNotifications(): Promise<void> {
  await Promise.all([Notifications.cancelAllScheduledNotificationsAsync(), Notifications.dismissAllNotificationsAsync()]);
}

/** Show a notification now (the app may be open: the handler above shows it as a banner). */
export async function notifyNow(note: { title: string; body: string; url: string }): Promise<void> {
  if (!(await allowed())) return;
  await Notifications.scheduleNotificationAsync({
    content: { title: note.title, body: note.body, data: { url: note.url } },
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
  });
}

/**
 * Where a tapped notification goes: the tap that launched the app, then
 * every tap after. Each is handled once (cleared), so a reload doesn't
 * replay it. Call once the router can navigate.
 */
export function onNotificationTap(open: (url: string) => void): () => void {
  const handle = (r: Notifications.NotificationResponse | null) => {
    if (r?.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    Notifications.clearLastNotificationResponse();
    const url = r.notification.request.content.data?.url;
    if (typeof url === 'string') open(url);
  };
  handle(Notifications.getLastNotificationResponse());
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}
