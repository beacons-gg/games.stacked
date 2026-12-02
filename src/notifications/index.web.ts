/** The web build has no notifications: every call does nothing (index.ts is the phone's). */
export const notificationsSupported = false;
export const setupNotifications = async (): Promise<void> => {};
export const permissionGranted = async (): Promise<boolean> => false;
export const askPermission = async (): Promise<boolean> => false;
export const syncReminders = async (): Promise<void> => {};
export const clearNotifications = async (): Promise<void> => {};
export const notifyNow = async (_note: { title: string; body: string; url: string }): Promise<void> => {};
export const onNotificationTap = (_open: (url: string) => void): (() => void) => () => {};
