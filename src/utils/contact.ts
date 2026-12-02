import { buildLabel } from '@/hooks/use-ota';
import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';

/** Where players reach the people who run STACKED: support, and reports about other players. */
export const SUPPORT_EMAIL = 'stacked@beacons.gg';
export const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}`;

/**
 * What became of an email: `opened` in a mail app; `unknown` on the web,
 * where a browser can't tell whether anything handled it; `none` when there's
 * no mail app to open.
 */
export type EmailResult = 'opened' | 'unknown' | 'none';

/**
 * Opens a new email to support with the subject and body filled in, plus the
 * app's version and the device, so every report says what the player runs.
 */
export async function emailSupport(subject: string, body: string): Promise<EmailResult> {
  const about = `\n\n—\nVersion: ${buildLabel(Constants.expoConfig?.version)}\nDevice: ${Platform.OS} ${Platform.Version}`;
  const url = `${SUPPORT_MAILTO}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body + about)}`;
  try {
    await Linking.openURL(url);
    return Platform.OS === 'web' ? 'unknown' : 'opened';
  } catch {
    return 'none';
  }
}
