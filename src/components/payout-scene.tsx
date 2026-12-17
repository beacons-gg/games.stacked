/**
 * The pieces of a challenge's payout ("The house pays out"): a slowly turning
 * sunburst, a marquee whose bulbs chase round it, gold chips raining down,
 * and the GOAL REACHED stamp. Shared-value animations only (no entering or
 * layout animations: on Android they can lose views, see hand-card.tsx), and
 * each can sit still for Reduce Motion.
 */
import { colors, palette, radius } from '@/theme';
import { memo, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

const RAYS = 24;

/**
 * Gold rays all round (x, y), turning once in 40 s, over a `width` × `height`
 * area that it fills and clips. Plain views, not an SVG: Android would draw
 * an SVG this size as one huge bitmap.
 */
export const Rays = memo(function Rays({ width, height, x, y, still }: { width: number; height: number; x: number; y: number; still?: boolean }) {
  const turn = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    turn.value = withRepeat(withTiming(360, { duration: 40_000, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(turn);
  }, [still, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  // Enough to reach the farthest corner at any angle.
  const size = Math.ceil(2 * Math.hypot(Math.max(x, width - x), Math.max(y, height - y)));
  return (
    // Clipped here: spilling past the screen, it would give a web page something to scroll.
    <View pointerEvents="none" style={styles.clip}>
      <Animated.View style={[{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, opacity: 0.16 }, style]}>
        {/* Each line through the middle is two rays, with a gap at the centre. */}
        {Array.from({ length: RAYS / 2 }, (_, i) => (
          <View key={i} style={[styles.ray, { top: size / 2 - 1.5, width: size, transform: [{ rotate: `${(360 / RAYS) * i}deg` }] }]}>
            <View style={styles.rayHalf} />
            <View style={{ width: size * 0.2 }} />
            <View style={styles.rayHalf} />
          </View>
        ))}
      </Animated.View>
    </View>
  );
});

const BULBS = 15;

/** One bulb of the marquee; `lit` is the animated style of its phase in the chase. */
const Bulb = memo(function Bulb({ lit }: { lit: object }) {
  return (
    <View style={styles.bulb}>
      <Animated.View style={[styles.lit, lit]} />
    </View>
  );
});

/**
 * The deco frame with a row of bulbs along its top and bottom edges. `on`
 * lights them and sets them chasing (one in three lit, still, when `still`).
 */
export function MarqueeFrame({ on, still, children }: { on: boolean; still?: boolean; children: ReactNode }) {
  // Below -1: dark; -1: one bulb in three lit, still; from 0 up: one step each 140 ms.
  const chase = useSharedValue(-2);
  useEffect(() => {
    if (!on) return;
    if (still) {
      chase.value = -1;
      return;
    }
    chase.value = 0;
    chase.value = withRepeat(withTiming(300, { duration: 300 * 140, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(chase);
  }, [on, still, chase]);
  // Three phases, so three animated styles for all thirty bulbs.
  const phases = [usePhase(chase, 0), usePhase(chase, 1), usePhase(chase, 2)];
  const row = (edge: 'top' | 'bottom') => (
    <View style={[styles.bulbs, edge === 'top' ? { top: -5 } : { bottom: -5 }]}>
      {Array.from({ length: BULBS }, (_, i) => (
        // Clockwise: along the top, then back along the bottom.
        <Bulb key={i} lit={phases[(edge === 'top' ? i : BULBS - 1 - i) % 3]} />
      ))}
    </View>
  );
  return (
    <View style={styles.marquee}>
      <View style={styles.innerRule} pointerEvents="none" />
      {row('top')}
      {row('bottom')}
      {children}
    </View>
  );
}

function usePhase(chase: SharedValue<number>, phase: number) {
  return useAnimatedStyle(() => ({
    opacity: chase.value < -1 ? 0 : chase.value < 0 ? (phase === 0 ? 1 : 0) : (Math.floor(chase.value) + phase) % 3 === 0 ? 1 : 0,
  }));
}

/** A stamp that thumps down onto its corner when `down`. */
export const Stamp = memo(function Stamp({ label, down, still }: { label: string; down: boolean; still?: boolean }) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (down) t.value = still ? 1 : withTiming(1, { duration: 320, easing: Easing.out(Easing.back(2)) });
  }, [down, still, t]);
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, t.value * 1.4), transform: [{ rotate: '9deg' }, { scale: 2.4 - 1.4 * t.value }] }));
  return (
    <Animated.View pointerEvents="none" style={[styles.stamp, style]}>
      <View style={styles.stampRule} />
      <Text style={styles.stampText}>{label}</Text>
    </Animated.View>
  );
});

const CHIP_COLORS = [palette.garnet, colors.panel, '#1E4030', colors.bgDeep];
const CHIPS = 26;
/** The last chip is gone by then: the rain unmounts. */
const RAIN_MS = 3200;

function Chip({ i, width, height }: { i: number; width: number; height: number }) {
  const y = useSharedValue(0);
  // Spread by index, the same every time: no Math.random in render.
  const left = ((i * 47) % 100) / 100;
  const delay = (i * 83) % 500;
  const duration = 1500 + ((i * 131) % 1100);
  const spin = ((i * 61) % 720) - 360;
  useEffect(() => {
    y.value = withDelay(delay, withTiming(1, { duration, easing: Easing.bezier(0.3, 0.1, 0.6, 1) }));
  }, [y, delay, duration]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value * (height + 80) }, { rotate: `${y.value * spin}deg` }] }));
  return <Animated.View style={[styles.chip, { left: left * (width - 18), backgroundColor: CHIP_COLORS[i % CHIP_COLORS.length] }, style]} />;
}

/** Casino chips falling across the whole screen, once: mount it to start; it unmounts itself when they're gone. */
export const ChipRain = memo(function ChipRain({ width, height }: { width: number; height: number }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDone(true), RAIN_MS);
    return () => clearTimeout(t);
  }, []);
  if (done) return null;
  return (
    <View pointerEvents="none" style={styles.clip}>
      {Array.from({ length: CHIPS }, (_, i) => (
        <Chip key={i} i={i} width={width} height={height} />
      ))}
    </View>
  );
});

/** A soft glow that breathes behind a dealt card. */
export const Glow = memo(function Glow({ size, still }: { size: number; still?: boolean }) {
  const o = useSharedValue(0.7);
  useEffect(() => {
    if (still) return;
    o.value = withRepeat(withSequence(withTiming(1, { duration: 800 }), withTiming(0.55, { duration: 800 })), -1, false);
    return () => cancelAnimation(o);
  }, [still, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View pointerEvents="none" style={[styles.glow, { width: size, height: size, borderRadius: size / 2, marginLeft: -size / 2, marginTop: -size / 2 }, style]} />;
});

const styles = StyleSheet.create({
  clip: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  ray: { position: 'absolute', left: 0, height: 3, flexDirection: 'row' },
  rayHalf: { flex: 1, backgroundColor: palette.brass },
  marquee: {
    borderWidth: 1.5,
    borderColor: colors.gold,
    borderRadius: radius,
    backgroundColor: 'rgba(12,11,13,0.55)',
    paddingVertical: 18,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  innerRule: { ...StyleSheet.absoluteFill, margin: 4, borderWidth: 1, borderColor: colors.gold, opacity: 0.5, borderRadius: radius - 2 },
  bulbs: { position: 'absolute', left: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between' },
  bulb: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#5A4A30' },
  // A glow without elevation: Android would redraw a shadow at every step of the chase.
  lit: { ...StyleSheet.absoluteFill, borderRadius: 4, backgroundColor: '#FFE9B8', shadowColor: '#FFD68C', shadowOpacity: 0.95, shadowRadius: 6 },
  stamp: {
    position: 'absolute',
    right: -6,
    top: -14,
    borderWidth: 2,
    borderColor: colors.win,
    backgroundColor: colors.bgDeep,
    borderRadius: radius,
    paddingVertical: 4,
    paddingHorizontal: 8,
    zIndex: 5,
  },
  stampRule: { ...StyleSheet.absoluteFill, margin: 2, borderWidth: 1, borderColor: colors.win, opacity: 0.5, borderRadius: 2 },
  stampText: { color: colors.win, fontSize: 11, fontWeight: '900', letterSpacing: 1.8 },
  chip: { position: 'absolute', top: -40, width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderStyle: 'dashed', borderColor: palette.paleGold },
  glow: { position: 'absolute', left: '50%', top: '50%', backgroundColor: 'rgba(239,216,173,0.16)', shadowColor: palette.paleGold, shadowOpacity: 0.6, shadowRadius: 40 },
});
