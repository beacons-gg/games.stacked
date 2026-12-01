/**
 * The pieces every screen is built from, so they all read as one app: the
 * screen frame, section labels, tiles into other screens, badges, and the
 * shared text styles.
 */
import { colors, radius, titleStyle } from '@/theme';
import { goBack } from '@/utils/navigation';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Panel } from './ui';

export const COLUMN = 560;

/** A screen: back link, kicker, title, intro, then the content in one centred column. */
export function Screen({
  kicker,
  kickerColor = colors.gold,
  title,
  intro,
  back = true,
  right,
  children,
}: {
  kicker?: string;
  kickerColor?: string;
  title?: string;
  intro?: ReactNode;
  back?: boolean;
  /** Top-right of the header row (a status, a small action). */
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.col}>
          {back || right ? (
            <View style={styles.topRow}>
              {back ? <BackLink /> : <View />}
              {right}
            </View>
          ) : null}
          {kicker || title ? (
            <View style={styles.header}>
              {kicker ? <Text style={[text.kicker, { color: kickerColor }]}>{kicker}</Text> : null}
              {title ? (
                <Text style={text.title} accessibilityRole="header">
                  {title}
                </Text>
              ) : null}
              {intro ? <Text style={text.body}>{intro}</Text> : null}
            </View>
          ) : null}
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export function BackLink({ label = 'Back' }: { label?: string }) {
  return (
    <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel={label} hitSlop={12} style={styles.back}>
      {({ pressed }) => <Text style={[styles.backText, pressed && { opacity: 0.6 }]}>‹ {label}</Text>}
    </Pressable>
  );
}

/** Gold small caps over a group, with an optional count or status on the right. */
export function SectionLabel({ children, right, style }: { children: ReactNode; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.section, style]}>
      <Text style={[text.kicker, { flexShrink: 1 }]}>{children}</Text>
      {right ? <Text style={styles.sectionRight}>{right}</Text> : null}
    </View>
  );
}

/** Something waiting for the player: READY, 1 TO CLAIM. */
export function Badge({ label, tone = 'gold' }: { label: string; tone?: 'gold' | 'win' | 'mute' }) {
  const bg = tone === 'gold' ? colors.gold : tone === 'win' ? colors.win : 'transparent';
  const fg = tone === 'mute' ? colors.textMute : colors.bgDeep;
  return (
    <View style={[styles.badge, { backgroundColor: bg, borderColor: tone === 'mute' ? colors.line : bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

/**
 * The way into another screen: a framed panel with a kicker, a title, its
 * state, and a chevron. `children` go under the title (a preview).
 */
export function Tile({
  kicker,
  title,
  detail,
  badge,
  onPress,
  children,
  style,
  accessibilityLabel,
}: {
  kicker?: string;
  title: string;
  detail?: string;
  badge?: ReactNode;
  onPress: () => void;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [title, detail].filter(Boolean).join(', ')}
      style={style}
    >
      {({ pressed }) => (
        <Panel style={[styles.tile, pressed && { opacity: 0.85 }]}>
          {kicker || badge ? (
            <View style={styles.tileTop}>
              {kicker ? <Text style={[text.kicker, { flexShrink: 1 }]}>{kicker}</Text> : <View />}
              {badge}
            </View>
          ) : null}
          <View style={styles.tileRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={text.tileTitle} numberOfLines={1}>
                {title}
              </Text>
              {detail ? <Text style={text.small}>{detail}</Text> : null}
            </View>
            <Text style={styles.chevron}>›</Text>
          </View>
          {children}
        </Panel>
      )}
    </Pressable>
  );
}

/** Shared text styles: use these rather than per-screen copies. */
export const text = StyleSheet.create({
  kicker: { color: colors.gold, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  title: { color: colors.text, fontSize: 30, ...titleStyle() },
  tileTitle: { color: colors.text, fontSize: 20, ...titleStyle() },
  heading: { color: colors.text, fontSize: 18, ...titleStyle() },
  body: { color: colors.textDim, fontSize: 14, lineHeight: 21 },
  small: { color: colors.textMute, fontSize: 12, lineHeight: 17 },
  good: { color: colors.win, fontSize: 13, fontWeight: '800' },
  bad: { color: colors.lose, fontSize: 13, lineHeight: 19 },
  note: { color: colors.gold, fontSize: 13, fontWeight: '700', lineHeight: 19 },
  link: { color: colors.gold, fontWeight: '700', textDecorationLine: 'underline' },
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: 16, paddingBottom: 48 },
  col: { width: '100%', maxWidth: COLUMN, alignSelf: 'center', gap: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32 },
  back: { paddingVertical: 4, paddingRight: 12 },
  backText: { color: colors.textDim, fontSize: 16, fontWeight: '800', letterSpacing: 0.5 },
  header: { gap: 4, marginBottom: 2 },
  section: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginTop: 8 },
  sectionRight: { color: colors.textMute, fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  badge: { borderRadius: radius, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  tile: { gap: 8 },
  tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  tileRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chevron: { color: colors.gold, fontSize: 26, fontWeight: '300', marginTop: -4 },
});
