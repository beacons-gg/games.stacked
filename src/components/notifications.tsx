import { askPermission, notificationsSupported } from '@/notifications';
import { updateSettings, useSettings } from '@/storage/settings';
import { StyleSheet, Text } from 'react-native';
import { text } from './layout';
import { Button, Panel } from './ui';

/** Turn notifications on: ask the system, and remember the answer. */
export const turnNotificationsOn = async () => updateSettings({ notifications: await askPermission().catch(() => false) });

/** Asked once, in context (after a pack is opened), never at launch. */
export function NotificationsPrompt() {
  const { notifications } = useSettings();
  if (!notificationsSupported || notifications !== null) return null;
  return (
    <Panel style={styles.prompt}>
      <Text style={text.body}>
        Want a reminder when your next pack is ready? STACKED can also tell you when new objectives are up, and when a card you
        left in a stack has been won (it checks whenever you open it).
      </Text>
      <Button label="Turn on notifications" variant="secondary" onPress={() => void turnNotificationsOn()} />
      <Button label="Not now" variant="ghost" onPress={() => updateSettings({ notifications: false })} />
    </Panel>
  );
}

const styles = StyleSheet.create({
  prompt: { gap: 8, alignSelf: 'stretch' },
});
