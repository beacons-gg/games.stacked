/** The web build has no notifications: every call does nothing (index.ts is the phone's). */
type Note = { title: string; body: string; url: string };
export const notificationsSupported = false;
export const setupNotifications = async (_currentPath: () => string): Promise<void> => {};
export const askPermission = async (): Promise<boolean> => false;
export const clearPermissionIfRevoked = async (): Promise<void> => {};
export const syncReminders = async (): Promise<void> => {};
export const clearNotifications = async (): Promise<void> => {};
export const notifyNow = async (_note: Note): Promise<void> => {};
export const onNotificationTap = (_open: (url: string) => void): (() => void) => () => {};
