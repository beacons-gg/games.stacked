import { Linking } from 'react-native';

/** Where players reach the people who run STACKED: support, and reports about other players. */
export const SUPPORT_EMAIL = 'stacked@beacons.gg';

/**
 * Opens a new email to support with the subject and body filled in. Resolves
 * false when there's no mail app to open, so the screen can show the address.
 */
export async function emailSupport(subject: string, body: string): Promise<boolean> {
  const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
