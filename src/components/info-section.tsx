import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import { text } from './layout';
import { Panel } from './ui';

/** One titled section of a reading page (privacy policy, support): a panel with a kicker and paragraphs. */
export function InfoSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel style={styles.gap}>
      <Text style={text.kicker} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </Panel>
  );
}

/**
 * A paragraph in an InfoSection. Not selectable: on Android a selectable
 * Text swallows taps on the links nested in it.
 */
export function P({ children }: { children: ReactNode }) {
  return <Text style={text.body}>{children}</Text>;
}

const styles = StyleSheet.create({ gap: { gap: 8 } });
