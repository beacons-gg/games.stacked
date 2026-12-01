/**
 * A card in the run's hand, with its motion: dealt from the deck pile
 * (flies over face-down, turns over, lands with a small bounce), glides
 * sideways when cards before it leave or the hand is sorted, and is tossed up
 * when discarded.
 *
 * Only shared-value animations: Reanimated's layout animations (`entering`,
 * `layout`, `exiting`) lost cards on Android (Reanimated 4.5), so none are
 * used here. And whatever happens to the animation, a card ends visible and
 * face-up: once a deal's time is up, a plain timer swaps in the card with no
 * deal styles at all.
 */
import { DEFAULT_BACK } from '@/cosmetics/catalog';
import { haptic } from '@/utils/haptics';
import { TOSS_MS } from '@/utils/timing';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { CardBack } from './pack';

/** Flight from the deck to the hand. */
const FLY_MS = 420;
/** The turn-over, in the second half of the flight. */
const TURN_MS = 260;
/** Gliding to a new place in the hand. */
const GLIDE_MS = 220;
/** Extra time before the safety swap, past the deal's own length. */
const SETTLE_MARGIN_MS = 200;
/** If the card's position never comes back, show it anyway after this long. */
const FALLBACK_MS = 2500;

/** Where the deck pile sits on screen (its center, window coordinates), or null before it's measured. */
export type DeckPoint = RefObject<{ x: number; y: number } | null>;

export function HandCard({
  width,
  slotX,
  deck,
  delayFor,
  back,
  leaving = false,
  children,
}: {
  width: number;
  /** The card's x within the hand: when it changes, the card glides from its old place. */
  slotX: number;
  deck: DeckPoint;
  /** Asked once, when the deal starts: how long to wait (cards dealt together go one after another). */
  delayFor?: () => number;
  back?: string;
  /** Discarded: fly up and fade out. */
  leaving?: boolean;
  children: ReactNode;
}) {
  const height = Math.round(width * 1.4);
  const [settled, setSettled] = useState(false);
  const outer = useRef<View>(null);
  const started = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    // The safety net: never stay hidden, half-flown or half-turned.
    const list = timers.current;
    list.push(setTimeout(() => setSettled(true), FALLBACK_MS));
    return () => list.forEach(clearTimeout);
  }, []);

  // Deal: offset from the deck, scale, turn (0 face-down → 1 face-up), and hidden until measured.
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const scale = useSharedValue(1);
  const turn = useSharedValue(0);
  const shown = useSharedValue(0);
  // Glide and toss, on the outer view (kept after the deal settles).
  const shift = useSharedValue(0);
  const tossY = useSharedValue(0);

  const startDeal = () => {
    if (started.current) return;
    started.current = true;
    const delay = delayFor?.() ?? 0;
    outer.current?.measureInWindow((x, y, w, h) => {
      const from = deck.current;
      tx.value = from ? from.x - (x + w / 2) : 0;
      ty.value = from ? from.y - (y + h / 2) : -h * 1.5;
      scale.value = 0.35;
      shown.value = 1;
      const fly = { duration: FLY_MS, easing: Easing.out(Easing.cubic) };
      tx.value = withDelay(delay, withTiming(0, fly));
      ty.value = withDelay(delay, withTiming(0, fly));
      scale.value = withDelay(delay, withSequence(withTiming(1.06, { duration: FLY_MS - 60 }), withTiming(1, { duration: 140 })));
      turn.value = withDelay(delay + FLY_MS - TURN_MS, withTiming(1, { duration: TURN_MS }));
      timers.current.push(
        setTimeout(() => haptic.tick(), delay + FLY_MS),
        setTimeout(() => setSettled(true), delay + FLY_MS + SETTLE_MARGIN_MS),
      );
    });
  };

  // Glide: when the slot moves, start from the old place and slide to the new one.
  const lastX = useRef(slotX);
  useLayoutEffect(() => {
    if (lastX.current !== slotX) {
      shift.value = withSequence(withTiming(lastX.current - slotX, { duration: 0 }), withTiming(0, { duration: GLIDE_MS, easing: Easing.out(Easing.quad) }));
      lastX.current = slotX;
    }
  }, [slotX, shift]);

  useEffect(() => {
    if (!leaving) return;
    tossY.value = withTiming(-height * 0.9, { duration: TOSS_MS, easing: Easing.in(Easing.quad) });
  }, [leaving, height, tossY]);

  const outerStyle = useAnimatedStyle(() => ({
    // Fades as it flies: fully gone at the top of the toss.
    opacity: interpolate(tossY.value, [0, -height * 0.9], [1, 0], 'clamp'),
    transform: [{ translateX: shift.value }, { translateY: tossY.value }, { rotate: `${interpolate(tossY.value, [0, -height], [0, -12])}deg` }],
  }));
  const flight = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));
  const face = useAnimatedStyle(() => ({
    opacity: turn.value >= 0.5 ? 1 : 0,
    transform: [{ perspective: 700 }, { rotateY: `${interpolate(turn.value, [0.5, 1], [-90, 0], 'clamp')}deg` }],
  }));
  const backSide = useAnimatedStyle(() => ({
    opacity: turn.value < 0.5 ? 1 : 0,
    transform: [{ perspective: 700 }, { rotateY: `${interpolate(turn.value, [0, 0.5], [0, 90], 'clamp')}deg` }],
  }));

  return (
    <Animated.View style={outerStyle}>
      {/* Measured for the flight: a plain view, at the card's place in the hand. */}
      <View ref={outer} onLayout={startDeal} collapsable={false}>
        {settled ? (
          <View>{children}</View>
        ) : (
          <Animated.View style={flight}>
            <Animated.View style={face}>{children}</Animated.View>
            <Animated.View style={[styles.back, backSide]} pointerEvents="none">
              <CardBack width={width} design={back ?? DEFAULT_BACK} />
            </Animated.View>
          </Animated.View>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  back: { position: 'absolute', top: 0, left: 0 },
});
