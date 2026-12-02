import { colors } from '@/theme';
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Panel, PANEL_INSET } from './ui';

/** How wide a sheet gets, and the backdrop's padding around it. */
export const SHEET_MAX = 480;
export const SHEET_MARGIN = 16;

/** The width inside a sheet on a screen `width` wide. */
export const sheetInner = (width: number) => Math.min(width - SHEET_MARGIN * 2, SHEET_MAX) - PANEL_INSET * 2;

/**
 * A panel over the screen (help, the deck swap), closed by its button, a tap
 * outside, or Android's back.
 */
export function Sheet({ visible, onClose, closeLabel = 'Close', children }: { visible: boolean; onClose: () => void; closeLabel?: string; children: ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {/* Tapping outside closes; the sheet is a sibling so taps and screen readers reach its content (as in run-info). */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={closeLabel} />
        {/* Only as tall as the sheet, so the space around it is the backdrop's to tap. */}
        <ScrollView style={styles.scroll} accessibilityViewIsModal>
          <Panel style={styles.sheet}>
            {children}
            <Button label={closeLabel} variant="secondary" onPress={onClose} />
          </Panel>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', padding: SHEET_MARGIN },
  scroll: { flexGrow: 0 },
  sheet: { width: '100%', maxWidth: SHEET_MAX, alignSelf: 'center', gap: 14 },
});
