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

/** A paragraph in an InfoSection. Selectable, so an address or a sentence can be copied. */
export function P({ children }: { children: ReactNode }) {
  return (
    <Text style={text.body} selectable>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({ gap: { gap: 8 } });
