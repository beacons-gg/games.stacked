import { serialQueue } from '@/storage/kv';
import { loadSettings, updateSettings } from '@/storage/settings';
import { todaysPack } from '@/storage/daily';
import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';
import { planReminders } from './plan';

/**
 * Local notifications: scheduled on this phone, never pushed from a server,
 * so nothing about them leaves the device. Off until the player turns them
 * on (after opening a pack, or on the You tab). What and when: plan.ts.
 */
export const notificationsSupported = true;

const CHANNEL = 'reminders';
type Note = { title: string; body: string; url: string };
const content = (n: Note) => ({ title: n.title, body: n.body, data: { url: n.url } });

/**
 * Once per launch: how a notification shows while the app is open (a banner,
 * unless it's about the screen already open: `currentPath`), and Android's
 * channel (it must exist before asking).
 */
export async function setupNotifications(currentPath: () => string): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const here = n.request.content.data?.url === currentPath();
      return { shouldShowBanner: !here, shouldShowList: !here, shouldPlaySound: false, shouldSetBadge: false };
    },
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Reminders', importance: Notifications.AndroidImportance.DEFAULT });
  }
}

async function permissionGranted(): Promise<boolean> {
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

/** The player turned notifications off in the system's Settings: the setting goes off too, so it's the one truth. */
export async function clearPermissionIfRevoked(): Promise<void> {
  if ((await loadSettings()).notifications && !(await permissionGranted())) updateSettings({ notifications: false });
}

async function allowed(): Promise<boolean> {
  return !!(await loadSettings()).notifications && (await permissionGranted());
}

/** One sync at a time, so one that started earlier can't schedule after a later one cleared them. */
const serial = serialQueue();

/** Schedule the reminders as they should be now (the only scheduled notifications), or clear them when off. */
export function syncReminders(now = Date.now()): Promise<void> {
  return serial(async () => {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!(await allowed())) return;
    const pack = await todaysPack(now);
    for (const r of planReminders({ now, packReadyAt: pack.claimed ? pack.readyAt : 0 })) {
      await Notifications.scheduleNotificationAsync({
        identifier: r.id,
        content: content(r),
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
      });
    }
  });
}

/** Every notification gone, scheduled and shown: for when the player deletes their identity. */
export async function clearNotifications(): Promise<void> {
  await Promise.all([Notifications.cancelAllScheduledNotificationsAsync(), Notifications.dismissAllNotificationsAsync()]);
}

/** Show a notification now (the app may be open: see setupNotifications). */
export async function notifyNow(note: Note): Promise<void> {
  if (!(await allowed())) return;
  await Notifications.scheduleNotificationAsync({ content: content(note), trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null });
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
