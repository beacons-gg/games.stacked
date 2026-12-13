import { updateSettings, useSettings } from '@/storage/settings';
import { colors } from '@/theme';
import { Pressable, StyleSheet, Text } from 'react-native';

/** Mutes sound effects (haptics are separate). Remembered across launches. */
export function SoundToggle() {
  const { sound } = useSettings();
  return (
    <Pressable
      onPress={() => updateSettings({ sound: !sound })}
      accessibilityRole="switch"
      accessibilityState={{ checked: sound }}
      accessibilityLabel="Sound effects"
      hitSlop={10}
    >
      <Text style={[styles.icon, !sound && styles.off]}>
        {sound ? '♪' : '♪̸'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  icon: { color: colors.textDim, fontSize: 20, fontWeight: '900' },
  off: { color: colors.textMute },
});
