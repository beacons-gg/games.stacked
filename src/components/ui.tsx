import { colors, radius } from '@/theme';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

export function Button({
  label,
  sublabel,
  pips,
  onPress,
  variant = 'primary',
  disabled,
  style,
  size = 'md',
}: {
  label: string;
  sublabel?: string;
  /** Pips before the sublabel, in the button's text colour ("2 of 3 runs left today"). */
  pips?: { total: number; left: number };
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  style?: ViewStyle;
  /** sm: a button inside a compact panel (Street Deal's block panel). */
  size?: 'sm' | 'md' | 'lg';
}) {
  const palette = {
    primary: { bg: colors.gold, fg: colors.bgDeep, border: colors.goldEdge },
    secondary: { bg: colors.panelHi, fg: colors.text, border: colors.line },
    ghost: { bg: 'transparent', fg: colors.textDim, border: 'transparent' },
    danger: { bg: colors.dangerBg, fg: colors.mult, border: colors.dangerEdge },
  }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.button,
        size === 'lg' && styles.lg,
        size === 'sm' && styles.sm,
        { backgroundColor: palette.bg, borderColor: palette.border, opacity: disabled ? 0.4 : 1 },
        pressed && !disabled && { transform: [{ translateY: 2 }], opacity: 0.9 },
        style,
      ]}
    >
      <Text style={[styles.label, size === 'lg' && styles.lgLabel, size === 'sm' && styles.smLabel, { color: palette.fg }]} numberOfLines={1} adjustsFontSizeToFit>
        {label}
      </Text>
      {pips ? (
        <View style={styles.subRow}>
          <Pips total={pips.total} left={pips.left} color={palette.fg} />
          {sublabel ? <Text style={[styles.sub, styles.subBeside, { color: palette.fg }]}>{sublabel}</Text> : null}
        </View>
      ) : sublabel ? (
        <Text style={[styles.sub, { color: palette.fg }]}>{sublabel}</Text>
      ) : null}
    </Pressable>
  );
}

/** A Panel's padding plus its border, each side: what's left inside for content. */
export const PANEL_INSET = 15;

export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.panel, style]}>
      {/* Deco double rule: a hairline just inside the border, in the border's colour. */}
      <View pointerEvents="none" style={[styles.innerRule, { borderColor: StyleSheet.flatten(style)?.borderColor ?? colors.line }]} />
      {children}
    </View>
  );
}

/** The Deco diamond: a small square on its point, by a section label or between stats. */
export function Diamond({ size = 6, color = colors.gold, style }: { size?: number; color?: string; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ width: size, height: size, backgroundColor: color, transform: [{ rotate: '45deg' }] }, style]} />;
}

/** A thin bar filled to `fraction` (0..1). */
export function ProgressBar({ fraction, color = colors.gold, height = 6, style }: { fraction: number; color?: string; height?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.track, { height }, style]}>
      <View style={[styles.fill, { width: `${Math.min(1, Math.max(0, fraction)) * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

export function Pips({ total, left, color }: { total: number; left: number; color: string }) {
  return (
    <View style={styles.pips}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[styles.pip, { borderColor: color, backgroundColor: i < left ? color : 'transparent' }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: radius,
    borderWidth: 1,
    borderBottomWidth: 2,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lg: { minHeight: 68 },
  sm: { minHeight: 38, paddingHorizontal: 12 },
  smLabel: { fontSize: 14 },
  label: { fontSize: 17, fontWeight: '900', letterSpacing: 1 },
  lgLabel: { fontSize: 24, letterSpacing: 3 },
  sub: { fontSize: 11, fontWeight: '700', opacity: 0.75, marginTop: 1 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  subBeside: { marginTop: 0, flexShrink: 1 },
  panel: {
    backgroundColor: colors.panel,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
  },
  innerRule: {
    position: 'absolute',
    top: 4,
    left: 4,
    right: 4,
    bottom: 4,
    borderWidth: 1,
    borderRadius: radius - 2,
    opacity: 0.55,
  },
  track: { borderRadius: radius, backgroundColor: colors.bgDeep, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius },
  pips: { flexDirection: 'row', gap: 4 },
  pip: { width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
});
