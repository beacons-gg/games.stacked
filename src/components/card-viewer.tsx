import type { FrameTier } from '@/cosmetics/catalog';
import type { PlayingCard } from '@/game';
import { colors } from '@/theme';
import { haptic } from '@/utils/haptics';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { CardBack } from './pack';
import { PlayingCardView } from './playing-card';

const MAX_TILT = 28;
const clamp = (v: number, m: number) => {
  'worklet';
  return Math.max(-m, Math.min(m, v));
};

/**
 * A card to look at: drag to tilt it in 3D (a highlight follows the tilt, so
 * foil and frames catch the light), tap to turn it over and see its back.
 * Tilting with the phone's own motion waits for a native build (expo-sensors).
 */
export function CardViewer({ card, width, frame, back, dimmed }: { card: PlayingCard; width: number; frame?: FrameTier | null; back?: string; dimmed?: boolean }) {
  const height = Math.round(width * 1.4);
  const rx = useSharedValue(0);
  const ry = useSharedValue(0);
  const turn = useSharedValue(0);
  const [showingBack, setShowingBack] = useState(false);

  const pan = Gesture.Pan()
    .onUpdate((e) => {
      ry.value = clamp((e.translationX / width) * MAX_TILT * 1.6, MAX_TILT);
      rx.value = clamp((-e.translationY / height) * MAX_TILT * 1.6, MAX_TILT);
    })
    .onEnd(() => {
      rx.value = withSpring(0, { damping: 12 });
      ry.value = withSpring(0, { damping: 12 });
    });
  const flip = () => {
    haptic.tap();
    setShowingBack((b) => !b);
  };
  const tap = Gesture.Tap().onEnd(() => {
    turn.value = withTiming(turn.value >= 90 ? 0 : 180, { duration: 420 });
    runOnJS(flip)();
  });

  const face = useAnimatedStyle(() => ({
    transform: [{ perspective: 900 }, { rotateX: `${rx.value}deg` }, { rotateY: `${ry.value + turn.value}deg` }],
  }));
  const backSide = useAnimatedStyle(() => ({
    transform: [{ perspective: 900 }, { rotateX: `${rx.value}deg` }, { rotateY: `${ry.value + turn.value + 180}deg` }],
  }));
  // A band of light that slides across as the card tilts.
  const shine = useAnimatedStyle(() => {
    const t = ry.value - rx.value;
    return {
      opacity: interpolate(Math.abs(t), [0, MAX_TILT], [0.05, 0.42]),
      transform: [{ translateX: interpolate(t, [-MAX_TILT, MAX_TILT], [-width, width]) }, { rotate: '22deg' }],
    };
  });

  return (
    <View style={styles.wrap}>
      <GestureDetector gesture={Gesture.Race(pan, tap)}>
        <View
          style={{ width: width + 12, height: height + 12, alignItems: 'center', justifyContent: 'center' }}
          accessible
          accessibilityRole="button"
          accessibilityLabel={showingBack ? 'Card back. Tap to turn it over.' : 'Tap to see the card’s back. Drag to tilt it.'}
          onAccessibilityTap={() => {
            turn.value = withTiming(turn.value >= 90 ? 0 : 180, { duration: 420 });
            flip();
          }}
        >
          <Animated.View style={[styles.side, face]}>
            <PlayingCardView card={card} width={width} frame={frame} dimmed={dimmed} />
            <View pointerEvents="none" style={[styles.shineClip, { width, height, borderRadius: Math.max(6, width * 0.12) }]}>
              <Animated.View style={[styles.shine, { height: height * 1.6, width: width * 0.35, top: -height * 0.3 }, shine]} />
            </View>
          </Animated.View>
          <Animated.View style={[styles.side, styles.abs, backSide]}>
            <CardBack width={width} design={back} />
          </Animated.View>
        </View>
      </GestureDetector>
      <Text style={styles.hint}>Drag to tilt · tap to turn over</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 6 },
  side: { backfaceVisibility: 'hidden', alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  shineClip: { position: 'absolute', top: 0, left: 0, overflow: 'hidden' },
  shine: { position: 'absolute', left: '32%', backgroundColor: 'rgba(255,255,255,0.9)' },
  hint: { color: colors.textMute, fontSize: 11 },
});
