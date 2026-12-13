/**
 * The pieces every screen is built from, so they all read as one app: the
 * screen frame, section labels, tiles into other screens, badges, and the
 * shared text styles.
 */
import { colors, palette, radius, titleStyle } from '@/theme';
import { goBack } from '@/utils/navigation';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { DecoIcon, type DecoIconName } from './deco-icons';
import { Diamond, Panel } from './ui';

export const COLUMN = 560;
/** The screen's padding each side. */
export const SCREEN_PAD = 16;
/** A tab's screen: the tab bar under it takes the bottom inset. */
const TAB_EDGES = ['top', 'left', 'right'] as const;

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

/** Over a group: a gold diamond (or the group's icon), gold small caps, a hairline rule, and a count, status or action on the right. */
export function SectionLabel({ children, icon, right, style }: { children: ReactNode; icon?: DecoIconName; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.section, style]}>
      {icon ? <DecoIcon name={icon} size={17} color={colors.gold} /> : <Diamond style={styles.sectionDiamond} />}
      <Text style={[text.kicker, styles.sectionText]}>{children}</Text>
      <View style={styles.sectionRule} />
      {!right ? null : typeof right === 'string' || typeof right === 'number' ? <Text style={text.count}>{right}</Text> : right}
    </View>
  );
}

/**
 * A state or a fact in a ruled pill, instead of a sentence: something waiting
 * for the player (READY, 1 TO CLAIM), a raid's clock (`raid`), or ruled in a
 * `color` of its own (a reward's rarity, sage for in reach). `big`: a screen's
 * facts under its title (20 min, up to 6, 2 rounds), in a Badges row.
 */
export function Badge({
  label,
  tone = 'gold',
  color,
  icon,
  big,
  accessibilityLabel,
}: {
  label: string;
  tone?: keyof typeof BADGE;
  color?: string;
  icon?: DecoIconName;
  big?: boolean;
  accessibilityLabel?: string;
}) {
  const { bg, fg, border, mark = fg }: BadgeLook = color ? { bg: 'transparent', fg: color, border: color } : BADGE[tone];
  return (
    <View style={[styles.badge, big && styles.badgeBig, { backgroundColor: bg, borderColor: border }]} accessible={!!accessibilityLabel} accessibilityLabel={accessibilityLabel}>
      {icon ? <DecoIcon name={icon} size={big ? 14 : 10} color={mark} /> : null}
      <Text style={[styles.badgeText, big && styles.badgeTextBig, { color: fg }]}>{label}</Text>
    </View>
  );
}

/** Badges in a row, wrapping on a narrow phone. */
export function Badges({ children }: { children: ReactNode }) {
  return <View style={styles.badges}>{children}</View>;
}

type BadgeLook = { bg: string; fg: string; border: string; mark?: string };
const BADGE = {
  gold: { bg: colors.gold, fg: colors.bgDeep, border: colors.gold },
  win: { bg: colors.win, fg: colors.bgDeep, border: colors.win },
  mute: { bg: 'transparent', fg: colors.textMute, border: colors.line },
  /** A plain fact: its words light, its icon gold. */
  fact: { bg: 'transparent', fg: colors.textDim, border: colors.line, mark: colors.gold },
  /** Garnet, ruled in rose: a raid on the clock. */
  raid: { bg: palette.garnet, fg: colors.text, border: palette.rose },
} satisfies Record<string, BadgeLook>;

/**
 * The way into another screen: a framed panel with a kicker, a title, its
 * state, and a chevron. `children` go under the title (a preview).
 */
export function Tile({
  kicker,
  title,
  detail,
  badge,
  value,
  accent,
  status,
  untitled,
  onPress,
  children,
  style,
}: {
  kicker?: string;
  title: string;
  /** Under a section label of its own name: no title on show (screen readers still hear it); the preview takes its place. */
  untitled?: boolean;
  detail?: string;
  badge?: ReactNode;
  /** The kicker's and the frame's colour, when not gold (a raid's rose). */
  accent?: string;
  /** Where it stands, in words for screen readers, when the tile shows it as indicators instead of a `detail`. */
  status?: string;
  /** Beside the chevron: a score, a count. */
  value?: ReactNode;
  onPress: () => void;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[title, detail ?? status].filter(Boolean).join(', ')}
      style={style}
    >
      {({ pressed }) => (
        <Panel style={[styles.tile, accent ? { borderColor: accent } : null, pressed && { opacity: 0.85 }]}>
          {kicker || badge ? (
            <View style={styles.tileTop}>
              {kicker ? <Text style={[text.kicker, styles.tileKicker, accent ? { color: accent } : null]}>{kicker}</Text> : <View style={styles.tileKicker} />}
              {badge}
            </View>
          ) : null}
          <View style={styles.tileRow}>
            {untitled ? (
              <View style={{ flex: 1 }}>{children}</View>
            ) : (
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={text.tileTitle} numberOfLines={1}>
                  {title}
                </Text>
                {detail ? <Text style={text.small}>{detail}</Text> : null}
              </View>
            )}
            {value}
            <Text style={styles.chevron}>›</Text>
          </View>
          {untitled ? null : children}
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
  section: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  sectionDiamond: { marginHorizontal: 1 },
  sectionText: { flexShrink: 1, letterSpacing: 2 },
  sectionRule: { flex: 1, minWidth: 12, borderTopWidth: 1, borderTopColor: colors.line, opacity: 0.7 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: radius, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { fontSize: 10, fontWeight: '900', letterSpacing: 1.2, fontVariant: ['tabular-nums'] },
  badgeBig: { gap: 5, minHeight: 26, paddingHorizontal: 8, paddingVertical: 0 },
  badgeTextBig: { fontSize: 13, fontWeight: '800', letterSpacing: 0 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  tile: { gap: 8 },
  tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  tileKicker: { flex: 1 },
  tileRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chevron: { color: colors.gold, fontSize: 26, fontWeight: '300', marginTop: -4 },
});
