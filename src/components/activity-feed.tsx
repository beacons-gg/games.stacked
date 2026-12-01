import { colors, formatScore } from '@/theme';
import { useBlockedPlayers } from '@/storage/blocked';
import { PlayerTag } from './avatar';
import { formatAgo, type ActivityEntry } from '@/world';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';

/**
 * Recent contributions from everyone, live. New entries slide in as other
 * players contribute anywhere in the world: the "this is shared" moment.
 */
export function ActivityFeed({ entries: all, compact }: { entries: ActivityEntry[]; compact?: boolean }) {
  // Blocked players' lines are hidden (their contributions still count in the totals).
  const blocked = useBlockedPlayers();
  const entries = all.filter((e) => !e.did || !blocked.includes(e.did));
  // Re-render every 30 s so "3m ago" stays true.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  if (!entries.length) {
    return <Text style={styles.empty}>No contributions yet. Be the first.</Text>;
  }
  return (
    <View style={{ gap: compact ? 2 : 6 }}>
      {entries.map((e, i) => (
        <Animated.View key={e.unique} entering={FadeIn.duration(220)} layout={LinearTransition.duration(180)} style={styles.row}>
          <View style={[styles.dot, { backgroundColor: e.mine ? colors.gold : i === 0 ? colors.win : colors.line }]} />
          {e.did ? (
            <PlayerTag did={e.did} you={e.mine} size={compact ? 16 : 20} style={[styles.who, compact && styles.compact, e.mine && { color: colors.gold }]} />
          ) : (
            <Text style={[styles.who, compact && styles.compact]}>{e.who}</Text>
          )}
          <Text style={[styles.text, compact && styles.compact]} numberOfLines={1}>
            {'added '}
            <Text style={styles.score}>{formatScore(e.score)}</Text>
          </Text>
          {e.at ? <Text style={styles.ago}>{formatAgo(now - e.at)}</Text> : null}
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { flex: 1, color: colors.textDim, fontSize: 14 },
  compact: { fontSize: 12 },
  who: { color: colors.text, fontWeight: '800', fontSize: 14, flexShrink: 1 },
  score: { color: colors.chips, fontWeight: '900', fontVariant: ['tabular-nums'] },
  ago: { color: colors.textMute, fontSize: 11 },
  empty: { color: colors.textMute, fontStyle: 'italic' },
});
