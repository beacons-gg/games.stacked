import { colors, titleStyle } from '@/theme';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { text } from './layout';
import { Button, Panel } from './ui';

/**
 * A "?" that opens the details only a few players want, so a screen can
 * stay short: for a Screen's `right`. A sheet over the screen, closed by its
 * button, a tap outside, or Android's back.
 */
export function HelpButton({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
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
      <Modal
        visible={open}
        transparent
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.backdrop}>
          {/* Tapping outside closes; the sheet is a sibling so taps and screen readers reach its content (as in run-info). */}
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} accessibilityLabel="Close help" />
          {/* Only as tall as the sheet, so the space around it is the backdrop's to tap. */}
          <ScrollView style={styles.scroll} accessibilityViewIsModal>
            <Panel style={[styles.sheet, styles.gap]}>
              <Text style={styles.title} accessibilityRole="header">
                {title}
              </Text>
              {children}
              <Button label="Close" variant="secondary" onPress={() => setOpen(false)} />
            </Panel>
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

/** A titled part of a help sheet. */
export function HelpPart({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.part}>
      <Text style={text.kicker}>{title}</Text>
      <Text style={text.body}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  mark: { color: colors.gold, fontSize: 16, fontWeight: '900' },
  backdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', padding: 16 },
  scroll: { flexGrow: 0 },
  sheet: { width: '100%', maxWidth: 480, alignSelf: 'center' },
  gap: { gap: 14 },
  part: { gap: 4 },
  title: { color: colors.text, fontSize: 24, ...titleStyle() },
});
