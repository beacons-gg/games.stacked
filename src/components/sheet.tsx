import { colors } from '@/theme';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet } from 'react-native';
import { Button, Panel, PANEL_INSET } from './ui';

/** How wide a sheet gets, and the backdrop's padding around it. */
export const SHEET_MAX = 480;
export const SHEET_MARGIN = 16;

/** The width inside a sheet on a screen `width` wide. */
export const sheetInner = (width: number) => Math.min(width - SHEET_MARGIN * 2, SHEET_MAX) - PANEL_INSET * 2;

/**
 * A panel over the screen (help, the deck swap, joining the World), closed by
 * its button, a tap outside, or Android's back, unless it has no `onClose`.
 */
export function Sheet({
  visible,
  onClose,
  closeLabel = 'Close',
  closeVariant = 'secondary',
  children,
}: {
  visible: boolean;
  /** Left out: no way to close it but its own buttons (a step that must be finished). */
  onClose?: () => void;
  closeLabel?: string;
  /** 'ghost' when the sheet has its own main button, so "Not now" doesn't compete with it. */
  closeVariant?: 'secondary' | 'ghost';
  children: ReactNode;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose ?? (() => {})}
    >
      {/* Rises above the keyboard, so a sheet's text field stays in view (the join-world sheet). */}
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {/* Tapping outside closes; the sheet is a sibling so taps and screen readers reach its content (as in run-info). */}
        {onClose ? <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={closeLabel} /> : null}
        {/* Only as tall as the sheet, so the space around it is the backdrop's to tap. */}
        <ScrollView style={styles.scroll} accessibilityViewIsModal keyboardShouldPersistTaps="handled">
          <Panel style={styles.sheet}>
            {children}
            {onClose ? <Button label={closeLabel} variant={closeVariant} onPress={onClose} /> : null}
          </Panel>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', padding: SHEET_MARGIN },
  scroll: { flexGrow: 0 },
  sheet: { width: '100%', maxWidth: SHEET_MAX, alignSelf: 'center', gap: 14 },
});
