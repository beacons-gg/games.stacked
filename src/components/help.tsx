import { colors } from '@/theme';
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { P } from './info-section';
import { IconButton, text } from './layout';
import { Sheet } from './sheet';

/**
 * A "?" that opens the details only a few players want, so a screen can
 * stay short: for a Screen's `right`.
 */
export function HelpButton({ title, small, children }: { title: string; small?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <IconButton label={`Help: ${title}`} onPress={() => setOpen(true)} small={small}>
        <Text style={styles.mark}>?</Text>
      </IconButton>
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
  mark: { color: colors.gold, fontSize: 16, fontWeight: '900' },
  part: { gap: 4 },
});
