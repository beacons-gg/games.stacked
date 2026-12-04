/**
 * Small, reusable effects for scoring feedback. All Reanimated + core views
 * (plus expo-linear-gradient for shimmer), so they run on iOS, Android and web.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import { burstColors } from '@/theme';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

/** Text that pops up over something and floats away. Re-key it to replay. */
export function FloatingPopup({ text, color, size = 15, top = -18 }: { text: string; color: string; size?: number; top?: number }) {
  const y = useSharedValue(6);
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.6);
  useEffect(() => {
    y.value = withTiming(-34, { duration: 700, easing: Easing.out(Easing.cubic) });
    scale.value = withSequence(withTiming(1.15, { duration: 120 }), withTiming(1, { duration: 120 }));
    opacity.value = withSequence(withTiming(1, { duration: 80 }), withDelay(380, withTiming(0, { duration: 260 })));
  }, [y, opacity, scale]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ translateY: y.value }, { scale: scale.value }] }));
  return (
    <Animated.View pointerEvents="none" style={[styles.popupWrap, { top }, style]}>
      <Text style={[styles.popup, { color, fontSize: size }]} numberOfLines={1}>
        {text}
      </Text>
    </Animated.View>
  );
}

/** A ring that expands and fades, behind whatever just triggered. */
export function Ring({ color, size }: { color: string; size: number }) {
  const s = useSharedValue(0.6);
  const o = useSharedValue(0.9);
  useEffect(() => {
    s.value = withTiming(1.6, { duration: 450, easing: Easing.out(Easing.quad) });
    o.value = withTiming(0, { duration: 450 });
  }, [s, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scale: s.value }] }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.ring, { width: size, height: size, borderRadius: size / 2, borderColor: color, marginLeft: -size / 2, marginTop: -size / 2 }, style]}
    />
  );
}

function Particle({ angle, distance, color, delay, size }: { angle: number; distance: number; color: string; delay: number; size: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(delay, withTiming(1, { duration: 750, easing: Easing.out(Easing.cubic) }));
  }, [t, delay]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value < 0.7 ? 1 : 1 - (t.value - 0.7) / 0.3,
    transform: [
      { translateX: Math.cos(angle) * distance * t.value },
      { translateY: Math.sin(angle) * distance * t.value + 40 * t.value * t.value },
      { rotate: `${t.value * 360}deg` },
    ],
  }));
  return <Animated.View style={[styles.particle, { width: size, height: size, backgroundColor: color }, style]} />;
}


/** Confetti burst from the centre of its parent. Re-key it to replay. */
export function Burst({ count = 18, distance = 120 }: { count?: number; distance?: number }) {
  const parts = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        angle: (i / count) * Math.PI * 2 + (i % 3) * 0.2,
        distance: distance * (0.6 + ((i * 37) % 40) / 100),
        color: burstColors[i % burstColors.length],
        delay: (i % 4) * 25,
        size: 6 + (i % 3) * 3,
      })),
    [count, distance],
  );
  return (
    <View pointerEvents="none" style={styles.burst}>
      {parts.map((p, i) => (
        <Particle key={i} {...p} />
      ))}
    </View>
  );
}

type SheenProps = { width: number; height: number; colors: [string, string, string]; radius: number };

/** The sheen's diagonal band across a card, before it's moved. */
const sheenBand = (width: number, height: number) => ({ position: 'absolute' as const, top: -height * 0.3, left: width * 0.25, width: width * 0.5, height: height * 1.6 });

/** A slow diagonal sheen sweeping across a card: Foil and Holo variants. */
export function Shimmer({ width, height, colors, radius }: SheenProps) {
  const x = useSharedValue(-1);
  useEffect(() => {
    x.value = withRepeat(withSequence(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.quad) }), withDelay(900, withTiming(-1, { duration: 0 }))), -1);
  }, [x]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * width * 1.4 }, { rotate: '20deg' }] }));
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <Animated.View style={[sheenBand(width, height), style]}>
        <LinearGradient colors={colors} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ flex: 1 }} />
      </Animated.View>
    </View>
  );
}

/** The Shimmer's band held still across the card's upper left: no animation, for grids of hundreds of cards. */
export function StillSheen({ width, height, colors, radius }: SheenProps) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <View style={[sheenBand(width, height), { transform: [{ translateX: -width * 0.2 }, { rotate: '20deg' }] }]}>
        <LinearGradient colors={colors} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

/** Animates a number from its previous value to the new one. */
export function CountUp({ value, duration = 450, format, style }: { value: number; duration?: number; format: (n: number) => string; style?: TextStyle }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    let raf = 0;
    const from = shown;
    if (from === value) return;
    const start = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setShown(from + (value - from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- animate only when the target changes
  }, [value, duration]);
  return <Text style={style}>{format(shown)}</Text>;
}

const styles = StyleSheet.create({
  popupWrap: { position: 'absolute', top: -18, left: -40, right: -40, alignItems: 'center', zIndex: 20 },
  popup: { fontWeight: '900', textShadowColor: 'rgba(0,0,0,0.85)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  ring: { position: 'absolute', left: '50%', top: '50%', borderWidth: 3 },
  burst: { position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, zIndex: 30 },
  particle: { position: 'absolute', borderRadius: 2 },
});
