import * as Updates from 'expo-updates';
import { DevSettings, Platform } from 'react-native';
import { HOME } from './navigation';

/**
 * Start the app again from scratch, on Home, as on a first launch: for after
 * the player deleted their identity and everything on the device. Throws when
 * it can't (expo-updates turned off), and the player reopens the app.
 */
export async function restartApp(): Promise<void> {
  if (Platform.OS === 'web') return globalThis.location?.replace(HOME);
  if (__DEV__) return DevSettings.reload();
  await Updates.reloadAsync();
}
