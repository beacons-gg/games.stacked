import { Linking, Platform } from 'react-native';

/** Where players reach the people who run STACKED: support, and reports about other players. */
export const SUPPORT_EMAIL = 'stacked@beacons.gg';

/**
 * Opens a new email to support with the subject and body filled in. Resolves
 * true only when a mail app surely opened: false when there's none, and
 * always false on the web, where a browser can't tell. Show the address then.
 */
export async function emailSupport(subject: string, body: string): Promise<boolean> {
  const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  try {
    await Linking.openURL(url);
    return Platform.OS !== 'web';
  } catch {
    return false;
  }
}
