import { askPermission, notificationsSupported, permissionGranted } from '@/notifications';
import { updateSettings, useSettings } from '@/storage/settings';
import { colors } from '@/theme';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text } from 'react-native';
import { text } from './layout';
import { Button, Panel } from './ui';

let asking = false;
/** Turn notifications on: ask the system (once at a time), and remember the answer. */
async function turnOn() {
  if (asking) return;
  asking = true;
  try {
    updateSettings({ notifications: await askPermission() });
  } catch {
    updateSettings({ notifications: false });
  } finally {
    asking = false;
  }
}

/** Whether the system allows notifications, checked again whenever the player comes back (from Settings, say). */
function usePermission(): boolean | null {
  const [granted, setGranted] = useState<boolean | null>(null);
  useEffect(() => {
    const check = () => void permissionGranted().then(setGranted, () => setGranted(false));
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, []);
  return granted;
}

/**
 * Notifications on or off, beside the sound toggle on Home. Phones only. On
 * means the player turned them on and the system still allows them.
 */
export function NotificationsToggle() {
  const { notifications } = useSettings();
  const granted = usePermission();
  if (!notificationsSupported) return null;
  const on = !!notifications && granted !== false;
  return (
    <Pressable
      onPress={() => (on ? updateSettings({ notifications: false }) : void turnOn())}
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
        Want a reminder when your next pack is ready? STACKED can also tell you when new objectives are up, and when a card you
        dropped has been won (it checks whenever you open it).
      </Text>
      <Button label="Turn on notifications" variant="secondary" onPress={() => void turnOn()} />
      <Button label="Not now" variant="ghost" onPress={() => updateSettings({ notifications: false })} />
    </Panel>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.textDim, fontSize: 13, fontWeight: '700' },
  off: { color: colors.textMute },
  prompt: { gap: 8, alignSelf: 'stretch' },
});
