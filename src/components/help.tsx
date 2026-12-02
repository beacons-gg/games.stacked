import { colors } from '@/theme';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { P } from './info-section';
import { text } from './layout';
import { Sheet } from './sheet';

/**
 * A "?" that opens the details only a few players want, so a screen can
 * stay short: for a Screen's `right`.
 */
export function HelpButton({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Help: ${title}`}
        hitSlop={10}
        style={({ pressed }) => [styles.button, pressed && { opacity: 0.6 }]}
      >
        <Text style={styles.mark}>?</Text>
      </Pressable>
      <Sheet visible={open} onClose={close}>
        <Text style={text.title} accessibilityRole="header">
          {title}
        </Text>
        {children}
      </Sheet>
    </>
  );
}

/** A titled part of a help sheet. */
export function HelpPart({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.part}>
      <Text style={text.kicker}>{title}</Text>
      <P>{children}</P>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  mark: { color: colors.gold, fontSize: 16, fontWeight: '900' },
  part: { gap: 4 },
});
