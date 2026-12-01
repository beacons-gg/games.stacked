/**
 * Motion vocabulary for the whole UI: short eased timings, no springs. Things
 * settle; they don't wobble. Keep big moments (×Mult, a round clear) for
 * scoring, where they mean something.
 */
import { Easing, withSequence, withTiming } from 'react-native-reanimated';

const EASE_OUT = Easing.out(Easing.cubic);

/** A quick scale pop to `peak` and straight back to 1. */
export function pop(peak: number, up = 80, down = 160) {
  return withSequence(withTiming(peak, { duration: up, easing: EASE_OUT }), withTiming(1, { duration: down, easing: EASE_OUT }));
}

/** Ease to a value, e.g. lifting a selected card. */
export function settle(to: number, duration = 120) {
  return withTiming(to, { duration, easing: EASE_OUT });
}
