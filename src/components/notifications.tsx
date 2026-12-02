import { askPermission, notificationsSupported } from '@/notifications';
import { updateSettings, useSettings } from '@/storage/settings';
import { colors } from '@/theme';
import { Pressable, StyleSheet, Text } from 'react-native';
import { text } from './layout';
import { Button, Panel } from './ui';

/** Turn notifications on: ask the system, and remember the answer. */
async function turnOn() {
  updateSettings({ notifications: await askPermission() });
}

/** Notifications on or off, beside the sound toggle on Home. Phones only. */
export function NotificationsToggle() {
  const { notifications } = useSettings();
  if (!notificationsSupported) return null;
  const on = !!notifications;
  return (
    <Pressable
      onPress={() => (on ? updateSettings({ notifications: false }) : turnOn())}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel="Notifications"
      hitSlop={10}
    >
      <Text style={[styles.label, !on && styles.off]}>{on ? 'Notifications on' : 'Notifications off'}</Text>
    </Pressable>
  );
}

/** Asked once, in context (after a pack is opened), never at launch. */
export function NotificationsPrompt() {
  const { notifications } = useSettings();
  if (!notificationsSupported || notifications !== null) return null;
  return (
    <Panel style={styles.prompt}>
      <Text style={text.body}>
        Want a reminder when your next pack is ready? STACKED can also tell you when new objectives are up, and when someone wins a
        card you dropped.
      </Text>
      <Button label="Turn on notifications" variant="secondary" onPress={turnOn} />
      <Button label="Not now" variant="ghost" onPress={() => updateSettings({ notifications: false })} />
    </Panel>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.textDim, fontSize: 13, fontWeight: '700' },
  off: { color: colors.textMute },
  prompt: { gap: 8, alignSelf: 'stretch' },
});
