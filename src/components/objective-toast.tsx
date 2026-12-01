import type { ObjectiveDefinition } from '@/progress/objectives';
import { colors, radius } from '@/theme';
import { useEffect } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';

/** A short banner when a run completes an objective or achievement. */
export function ObjectiveToast({ def, onDone }: { def: ObjectiveDefinition | undefined; onDone: () => void }) {
  useEffect(() => {
    if (!def) return;
    const t = setTimeout(onDone, 2600);
    return () => clearTimeout(t);
  }, [def, onDone]);
  if (!def) return null;
  return (
    <Animated.View key={def.id} entering={FadeInUp.duration(220)} exiting={FadeOutUp.duration(200)} style={styles.toast} pointerEvents="none" accessibilityLiveRegion="polite">
      <Text style={styles.kicker}>{def.category === 'daily' ? '✓ OBJECTIVE COMPLETE' : '★ ACHIEVEMENT'}</Text>
      <Text style={styles.name}>
        {def.name}
        {def.rewardPack ? <Text style={styles.reward}> · reward waiting</Text> : null}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    top: 8,
    left: 16,
    right: 16,
    zIndex: 40,
    backgroundColor: colors.panelHi,
    borderColor: colors.gold,
    borderWidth: 1,
    borderRadius: radius,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  kicker: { color: colors.gold, fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  name: { color: colors.text, fontSize: 15, fontWeight: '800' },
  reward: { color: colors.textDim, fontSize: 13, fontWeight: '600' },
});
