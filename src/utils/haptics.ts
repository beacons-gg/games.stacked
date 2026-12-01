import * as Haptics from 'expo-haptics';
import { getSettings } from '@/storage/settings';
import { Platform } from 'react-native';

const enabled = Platform.OS === 'ios' || Platform.OS === 'android';
const safe = (fn: () => Promise<void>) => {
  if (enabled && getSettings().haptics) fn().catch(() => {});
};

export const haptic = {
  select: () => safe(() => Haptics.selectionAsync()),
  tap: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  play: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  tick: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)),
  big: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)),
  success: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  fail: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
