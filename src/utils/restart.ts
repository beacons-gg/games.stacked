import * as Updates from 'expo-updates';
import { DevSettings, Platform } from 'react-native';

/**
 * Start the app again from scratch, as on a first launch: for after the
 * player deleted their identity and everything on the device.
 */
export async function restartApp(): Promise<void> {
  if (Platform.OS === 'web') return globalThis.location?.replace('/');
  if (__DEV__) return DevSettings.reload();
  await Updates.reloadAsync();
}
