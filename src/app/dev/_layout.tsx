import { HOME } from '@/utils/navigation';
import { Redirect, Slot } from 'expo-router';

/**
 * Developer screens. They create keys and place rooms on the configured
 * server, so a release build sends anyone who finds the URL back home.
 */
export default function DevLayout() {
  if (!__DEV__) return <Redirect href={HOME} />;
  return <Slot />;
}
