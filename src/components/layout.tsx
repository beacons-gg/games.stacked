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
import Svg, { Path } from 'react-native-svg';
import { Panel } from './ui';

export const COLUMN = 560;
/** The screen's padding each side. */
export const SCREEN_PAD = 16;
/** A tab's screen: the tab bar under it takes the bottom inset. */
export const TAB_EDGES = ['top', 'left', 'right'] as const;

/**
 * A screen: the top row (Back, and a "?" or status on the right), the title
 * with its kicker under it, the intro, then the content in one centred column.
 * A tab's screen (`tab`) has no Back: its "?" sits beside the title, and the
 * tab bar takes the bottom inset.
 */
export function Screen({
  kicker,
  kickerColor = colors.gold,
  title,
  intro,
  tab,
  right,
  sticky,
  pinned,
  children,
}: {
  kicker?: string;
  kickerColor?: string;
  title?: string;
  intro?: ReactNode;
  tab?: boolean;
  /** Top-right of the header row (a status, a small action). */
  right?: ReactNode;
  /** Under the header: stays at the top while the content scrolls, when `pinned`. */
  sticky?: ReactNode;
  pinned?: boolean;
  children: ReactNode;
}) {
  const heading =
    kicker || title ? (
      <View style={[styles.header, !tab && styles.underTopRow]}>
        {title ? (
          <Text style={text.title} accessibilityRole="header">
            {title}
          </Text>
        ) : null}
        {kicker ? <Text style={[text.kicker, { color: kickerColor }]}>{kicker}</Text> : null}
        {intro ? <Text style={[text.body, styles.intro]}>{intro}</Text> : null}
      </View>
    ) : null;
  return (
    <SafeAreaView style={styles.safe} edges={tab ? TAB_EDGES : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" stickyHeaderIndices={sticky && pinned ? [1] : undefined}>
        <View style={styles.col}>
          {tab ? (
            heading || right ? (
              <View style={styles.tabTop}>
                {heading ?? <View />}
                {right}
              </View>
            ) : null
          ) : (
            <>
              <View style={styles.topRow}>
                <BackLink />
                {right}
              </View>
              {heading}
            </>
          )}
          {sticky ? null : children}
        </View>
        {/* An array, not a fragment: stickyHeaderIndices counts the ScrollView's children, and a fragment is one. */}
        {sticky
          ? [
              <View key="sticky" style={styles.sticky}>
                <View style={styles.col}>{sticky}</View>
              </View>,
              <View key="content" style={styles.col}>
                {children}
              </View>,
            ]
          : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const CHEVRON = (
  <Svg width={18} height={18} viewBox="0 0 24 24">
    <Path d="M14.5 5.5 8 12l6.5 6.5" fill="none" stroke={colors.textDim} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

/** Back, as an icon. */
export function BackLink() {
  return (
    <IconButton label="Back" onPress={goBack}>
      {CHEVRON}
    </IconButton>
  );
}

/** A screen's icon button (Back, "?"): a square, gilt-ruled frame; `small` in a tight game header. */
export function IconButton({ label, onPress, small, children }: { label: string; onPress: () => void; small?: boolean; children: ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [styles.iconButton, small && styles.iconButtonSmall, pressed && { opacity: 0.6 }]}
    >
      {children}
    </Pressable>
  );
}

/** Gold small caps over a group, with an optional count or status on the right. */
export function SectionLabel({ children, right, style }: { children: ReactNode; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.section, style]}>
      <Text style={[text.kicker, { flexShrink: 1 }]}>{children}</Text>
      {right ? <Text style={text.count}>{right}</Text> : null}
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
  /** A count beside a heading or a filter ("3 of 5", "64 found"). */
  count: { color: colors.textMute, fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  good: { color: colors.win, fontSize: 13, fontWeight: '800' },
  bad: { color: colors.lose, fontSize: 13, lineHeight: 19 },
  note: { color: colors.gold, fontSize: 13, fontWeight: '700', lineHeight: 19 },
  link: { color: colors.gold, fontWeight: '700', textDecorationLine: 'underline' },
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: SCREEN_PAD, paddingBottom: 48 },
  col: { width: '100%', maxWidth: COLUMN, alignSelf: 'center', gap: 12 },
  /** Opaque, so cards scroll under it; the padding keeps the gaps the column would have. */
  sticky: { backgroundColor: colors.bg, paddingVertical: 12, marginHorizontal: -SCREEN_PAD, paddingHorizontal: SCREEN_PAD },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36 },
  /** The title, then its kicker close under it as a caption. */
  header: { gap: 2, marginBottom: 2, flexShrink: 1 },
  tabTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  /** Closer to the top row than the column's gap. */
  underTopRow: { marginTop: -4 },
  intro: { marginTop: 4 },
  iconButton: { width: 36, height: 36, borderRadius: radius, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  iconButtonSmall: { width: 30, height: 30 },
  section: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginTop: 8 },
  badge: { borderRadius: radius, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  tile: { gap: 8 },
  tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  tileRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chevron: { color: colors.gold, fontSize: 26, fontWeight: '300', marginTop: -4 },
});
