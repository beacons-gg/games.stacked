import type { LiveChallenge } from '@/hooks/use-challenge';
import { colors, formatScore } from '@/theme';
import { plural } from '@/utils/names';
import type { ChallengePhase } from '@/world';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { pop } from './motion';

/**
 * The shared total, live. Pulses whenever someone, anywhere, contributes.
 * The status (open, goal reached, upcoming, ended) is the caller's badge or
 * banner; LIVE here means scores are coming in, so only while it's open.
 * `aside`: said at the end of the players line, in place of rewards left.
 */
export function ChallengeProgress({ live, phase, compact, aside }: { live: LiveChallenge; phase: ChallengePhase; compact?: boolean; aside?: ReactNode }) {
  const taking = phase.kind === 'open' || phase.kind === 'goal-reached';
  const { progress, state, pulse } = live;
  const fraction = progress?.fraction ?? 0;
  const bump = useSharedValue(1);
  useEffect(() => {
    if (pulse > 0) bump.value = pop(1.05, 100, 200);
  }, [pulse, bump]);
  const num = useAnimatedStyle(() => ({ transform: [{ scale: bump.value }] }));

  if (state === 'offline' || state === 'missing') {
    return (
      <Text style={styles.offline}>
        {state === 'offline'
          ? "Can't reach the shared world right now. The Arcade works offline."
          : 'This challenge has not been placed on its server yet.'}
      </Text>
    );
  }
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.row}>
        <Animated.Text style={[compact ? styles.totalSm : styles.total, num]}>
          {progress ? formatScore(progress.total) : '…'}
        </Animated.Text>
        <Text style={styles.goal}> / {progress ? formatScore(progress.goal) : '…'}</Text>
        {taking ? <Text style={[styles.live, { color: state === 'live' ? colors.win : colors.textMute }]}>{state === 'live' ? '● LIVE' : '○'}</Text> : null}
      </View>
      <View style={styles.track}>
        {/* A plain width: bursts of live updates must never leave the bar mid-animation. The number pulses instead. */}
        <View
          style={[styles.fill, { width: `${fraction * 100}%`, backgroundColor: progress?.goalReached ? colors.win : colors.chips }]}
        />
      </View>
      {progress ? (
        <View style={styles.metaRow}>
          <Text style={styles.meta}>
            {plural(progress.contributors, 'player', 'players')}
            {/* Over: some of these may never unlock. The rewards list says what's left of each. */}
            {aside || phase.kind === 'ended' ? '' : ` · ${progress.rewardsLeft} rewards left`}
          </Text>
          {aside}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline' },
  total: { color: colors.text, fontSize: 34, fontWeight: '900', fontVariant: ['tabular-nums'] },
  totalSm: { color: colors.text, fontSize: 24, fontWeight: '900', fontVariant: ['tabular-nums'] },
  goal: { color: colors.textMute, fontSize: 15, fontWeight: '800', flex: 1 },
  live: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.bgDeep, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  meta: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  offline: { color: colors.textMute, fontSize: 13, lineHeight: 19 },
});
