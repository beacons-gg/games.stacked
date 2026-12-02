import { colors } from '@/theme';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

export interface ChipOption<T extends string> {
  id: T;
  label: string;
  /** A small count after the label ("Spares 2"). */
  count?: number;
}

/** One pill: a filter choice (`radio`), or a button that opens a picker (with `before` art and an `after` mark). */
export function Chip({
  label,
  on,
  count,
  before,
  after,
  role = 'radio',
  a11yLabel,
  onPress,
}: {
  label: string;
  on: boolean;
  count?: number;
  before?: ReactNode;
  after?: string;
  role?: 'radio' | 'button';
  a11yLabel: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      aria-checked={role === 'radio' ? on : undefined}
      accessibilityLabel={a11yLabel}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.7 }]}
    >
      {before}
      <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
        {label}
      </Text>
      {count ? <Text style={[styles.count, on && styles.chipTextOn]}>{count}</Text> : null}
      {after ? <Text style={[styles.count, on && styles.chipTextOn]}>{after}</Text> : null}
    </Pressable>
  );
}

/**
 * Pick one of a few filters: a row of chips that scrolls sideways when it
 * doesn't fit, so it stays one line on a phone.
 */
export function ChipRow<T extends string>({ label, options, value, onChange }: { label: string; options: ChipOption<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} accessibilityLabel={label}>
      {options.map((o) => (
        <Chip
          key={o.id}
          label={o.label}
          count={o.count}
          on={o.id === value}
          a11yLabel={`${label}: ${o.label}${o.count ? `, ${o.count}` : ''}`}
          onPress={() => onChange(o.id)}
        />
      ))}
    </ScrollView>
  );
}

/** Two or three tabs across the column, the chosen one underlined in gold. */
export function Tabs<T extends string>({ options, value, onChange }: { options: { id: T; label: string; detail?: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            accessibilityRole="tab"
            aria-selected={on}
            accessibilityLabel={[o.label, o.detail].filter(Boolean).join(', ')}
            style={[styles.tab, on && styles.tabOn]}
          >
            <Text style={[styles.tabText, on && { color: colors.gold }]}>{o.label}</Text>
            {o.detail ? <Text style={styles.tabDetail}>{o.detail}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 6, paddingRight: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32, paddingHorizontal: 11, borderRadius: 16, borderWidth: 1, borderColor: colors.line, flexShrink: 1 },
  chipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  chipText: { color: colors.textDim, fontSize: 13, fontWeight: '800', flexShrink: 1 },
  chipTextOn: { color: colors.bgDeep },
  count: { color: colors.gold, fontSize: 12, fontWeight: '900', fontVariant: ['tabular-nums'] },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.line },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 9, gap: 1, borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  tabOn: { borderBottomColor: colors.gold },
  tabText: { color: colors.textDim, fontSize: 13, fontWeight: '900', letterSpacing: 1.2 },
  tabDetail: { color: colors.textMute, fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
