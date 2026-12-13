/**
 * The Art Deco shapes that make the blocks on a screen look different from
 * one another: the STACKED wordmark between double rules, the marquee with
 * its sunburst and corner brackets, arched doorways, and the small
 * indicators that replace words (a progress ring, a clock with time left).
 */
import { colors, radius, titleStyle } from '@/theme';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { DecoIcon, type DecoIconName } from './deco-icons';
import { text } from './layout';
import { Diamond, Panel } from './ui';

/** STACKED, small, with its three cards, between double gilt rules. */
export function Wordmark() {
  return (
    <View style={styles.mast} accessible accessibilityRole="header" accessibilityLabel="STACKED">
      <View style={styles.doubleRule} />
      <View style={styles.wordmark}>
        <View style={styles.logo}>
          {LOGO.map((c) => (
            <View key={c.color} style={[styles.logoCard, { left: c.left, top: c.top, backgroundColor: c.color, transform: [{ rotate: c.tilt }] }]} />
          ))}
        </View>
        <Text style={styles.wordmarkText}>STACKED</Text>
      </View>
      <View style={styles.doubleRule} />
    </View>
  );
}

const LOGO = [
  { color: colors.chips, left: 0, top: 4, tilt: '-10deg' },
  { color: colors.mult, left: 8, top: 2, tilt: '-3deg' },
  { color: colors.gold, left: 16, top: 0, tilt: '5deg' },
];

/** Gold small caps between two small diamonds: ◆ ARCADE ◆. */
export function DiamondKicker({ children }: { children: string }) {
  return (
    <View style={styles.diamondKicker}>
      <Diamond size={5} />
      <Text style={text.kicker}>{children}</Text>
      <Diamond size={5} />
    </View>
  );
}

/** A panel with faint sunburst rays and gold corner brackets, for the main thing on a screen. */
export function Marquee({ children }: { children: ReactNode }) {
  return (
    <Panel style={styles.marquee}>
      {BURST}
      {CORNERS.map((c) => (
        <View key={c} pointerEvents="none" style={[styles.corner, styles[c]]} />
      ))}
      {children}
    </Panel>
  );
}

/** Rays from just above the middle, fanning up and out: drawn once. */
const BURST = (
  <Svg pointerEvents="none" width={420} height={260} viewBox="-100 -100 200 200" style={{ position: 'absolute', top: -40, left: '50%', marginLeft: -210, opacity: 0.16 }}>
    <G fill={colors.gold}>
      {[-90, -75, -60, -45, -30, -15, 0, 15, 30, 45, 60, 75, 90].map((a) => (
        <Path key={a} d="M0 0L-6 -100H6z" transform={`rotate(${a})`} />
      ))}
    </G>
  </Svg>
);
const CORNERS = ['tl', 'tr', 'bl', 'br'] as const;

/**
 * An arched doorway: its icon, its name, and its state at the foot (the
 * `status` in words, for screen readers). Gilded (`hot`) when something in it
 * is waiting for the player.
 */
export function Arch({
  icon,
  title,
  hot,
  status,
  onPress,
  children,
}: {
  icon: DecoIconName;
  title: string;
  hot?: boolean;
  status?: string | null;
  onPress: () => void;
  children?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={status ? `${title}, ${status}` : title}
      style={({ pressed }) => [styles.arch, hot && styles.archHot, pressed && { opacity: 0.85 }]}
    >
      <View pointerEvents="none" style={[styles.archRule, hot && styles.archRuleHot]} />
      <DecoIcon name={icon} size={34} color={colors.gold} />
      <Text style={styles.archTitle}>{title}</Text>
      <View style={styles.archFoot}>{children}</View>
    </Pressable>
  );
}

const RING = 34;
const RING_R = 14;
const RING_LENGTH = 2 * Math.PI * RING_R;
const RING_CIRCLE = { cx: RING / 2, cy: RING / 2, r: RING_R, fill: 'none', strokeWidth: 3.5 } as const;

/** How many of a few are done, as a ring that fills: 1/3. */
export function ProgressRing({ done, total }: { done: number; total: number }) {
  const filled = total ? Math.min(1, done / total) * RING_LENGTH : 0;
  return (
    <View style={styles.ring}>
      <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
        <Circle {...RING_CIRCLE} stroke={colors.bgDeep} />
        <Circle {...RING_CIRCLE} stroke={colors.gold} strokeDasharray={`${filled} ${RING_LENGTH}`} transform={`rotate(-90 ${RING / 2} ${RING / 2})`} />
      </Svg>
      <Text style={styles.ringText}>
        {done}/{total}
      </Text>
    </View>
  );
}

/** Time left, or until something is ready, beside a clock: ◷ 22h. */
export function ClockLabel({ children }: { children: string }) {
  return (
    <View style={styles.clock}>
      <DecoIcon name="clock" size={13} color={colors.textDim} />
      <Text style={styles.clockText}>{children}</Text>
    </View>
  );
}

/**
 * A raid pass to spend, as a gold ticket with notched ends: what it does,
 * then on the stub how many you hold (START 2) or what it costs (−1). `big`:
 * the screen's main button.
 */
export function Ticket({
  label,
  stub,
  onPress,
  accessibilityLabel,
  big,
  disabled,
}: {
  label: string;
  stub: string | number;
  onPress: () => void;
  accessibilityLabel: string;
  big?: boolean;
  disabled?: boolean;
}) {
  const textStyle = [styles.ticketText, big && styles.ticketTextBig];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      hitSlop={6}
      style={({ pressed }) => [styles.ticket, big && styles.ticketBig, disabled ? { opacity: 0.4 } : pressed && { opacity: 0.85 }]}
    >
      <View style={[styles.notch, big && styles.notchBig, { left: -NOTCH / 2 }]} />
      <View style={[styles.ticketMain, big && styles.ticketMainBig]}>
        <DecoIcon name="ticket" size={big ? 22 : 16} color={colors.bgDeep} />
        <Text style={textStyle} numberOfLines={1} adjustsFontSizeToFit>
          {label}
        </Text>
      </View>
      <View style={[styles.tear, big && styles.tearBig]} />
      <Text style={textStyle}>{stub}</Text>
      <View style={[styles.notch, big && styles.notchBig, { right: -NOTCH / 2 }]} />
    </Pressable>
  );
}

/** Back to where you are, over a map: cross hairs in a gilt-ruled square. Placed by `style`. */
export function LocateButton({ label, onPress, disabled, style }: { label: string; onPress: () => void; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [styles.locate, style, (pressed || disabled) && { opacity: 0.6 }]}
    >
      <DecoIcon name="locate" size={22} color={colors.gold} />
    </Pressable>
  );
}

/** A small action beside a section's label: its icon and a few words in a ruled frame. */
export function SectionAction({ icon, label, onPress }: { icon: DecoIconName; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={6} style={({ pressed }) => [styles.action, pressed && { opacity: 0.7 }]}>
      <DecoIcon name={icon} size={15} color={colors.gold} />
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

const ARCH = 64;
const NOTCH = 12;
/** A ticket's height, beside a label and as a screen's main button. */
const TICKET = 32;
const TICKET_BIG = 64;

const styles = StyleSheet.create({
  mast: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 2 },
  doubleRule: { flex: 1, height: 4, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line, opacity: 0.8 },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  logo: { width: 30, height: 24 },
  logoCard: { position: 'absolute', width: 13, height: 19, borderRadius: 2, borderWidth: 1.5, borderColor: colors.cardFace },
  wordmarkText: { color: colors.text, fontSize: 22, letterSpacing: 5, ...titleStyle('black') },
  diamondKicker: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  marquee: {
    // Clear of the corner brackets.
    paddingTop: 16,
    paddingHorizontal: 24,
    paddingBottom: 18,
    overflow: 'hidden',
    alignItems: 'center',
  },
  corner: { position: 'absolute', width: 12, height: 12, borderColor: colors.gold, opacity: 0.9 },
  tl: { top: 9, left: 9, borderTopWidth: 1.5, borderLeftWidth: 1.5 },
  tr: { top: 9, right: 9, borderTopWidth: 1.5, borderRightWidth: 1.5 },
  bl: { bottom: 9, left: 9, borderBottomWidth: 1.5, borderLeftWidth: 1.5 },
  br: { bottom: 9, right: 9, borderBottomWidth: 1.5, borderRightWidth: 1.5 },
  arch: {
    flex: 1,
    minHeight: 118,
    alignItems: 'center',
    gap: 5,
    paddingTop: 18,
    paddingHorizontal: 6,
    paddingBottom: 10,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.line,
    borderTopLeftRadius: ARCH,
    borderTopRightRadius: ARCH,
    borderBottomLeftRadius: radius,
    borderBottomRightRadius: radius,
  },
  archHot: { borderColor: colors.gold },
  archRule: {
    position: 'absolute',
    top: 4,
    left: 4,
    right: 4,
    bottom: 4,
    borderWidth: 1,
    borderColor: colors.line,
    opacity: 0.55,
    borderTopLeftRadius: ARCH - 4,
    borderTopRightRadius: ARCH - 4,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
  archRuleHot: { borderColor: colors.gold, opacity: 0.9 },
  archTitle: { color: colors.text, fontSize: 16, textAlign: 'center', ...titleStyle() },
  archFoot: { marginTop: 'auto', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  ringText: { color: colors.text, fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  clock: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ticket: { flexDirection: 'row', alignItems: 'center', gap: 8, height: TICKET, paddingHorizontal: 16, backgroundColor: colors.gold, borderRadius: 2, overflow: 'hidden' },
  ticketBig: { height: TICKET_BIG, gap: 12, paddingHorizontal: 18 },
  ticketMain: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ticketMainBig: { flex: 1, justifyContent: 'center', gap: 10 },
  /** The ticket's notches: bites the colour of the screen. */
  notch: { position: 'absolute', top: (TICKET - NOTCH) / 2, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: colors.bg },
  notchBig: { top: (TICKET_BIG - NOTCH) / 2 },
  ticketText: { color: colors.bgDeep, fontSize: 13, fontWeight: '900', letterSpacing: 1.6, fontVariant: ['tabular-nums'] },
  ticketTextBig: { fontSize: 17, letterSpacing: 2 },
  tear: { height: 20, borderLeftWidth: 1, borderStyle: 'dashed', borderColor: colors.bgDeep, opacity: 0.5 },
  tearBig: { height: TICKET_BIG, opacity: 0.4 },
  locate: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: radius,
    backgroundColor: colors.bgDeep,
    borderWidth: 1,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 10, borderRadius: radius, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  actionText: { color: colors.text, fontSize: 13, fontWeight: '800' },
  clockText: { color: colors.textDim, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
