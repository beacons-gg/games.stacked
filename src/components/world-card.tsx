import { useBeacon } from '@/hooks/use-beacon';
import { useChallenge } from '@/hooks/use-challenge';
import { useBlockedPlayers } from '@/storage/blocked';
import { colors } from '@/theme';
import { CHALLENGES, challengePhase, featuredChallenge, formatDuration, recentActivity } from '@/world';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ActivityFeed } from './activity-feed';
import { ChallengeProgress } from './challenge-progress';
import { Badge, text } from './layout';
import { Panel } from './ui';

/**
 * Home screen entry into the World: the live total and who just played,
 * so it's obvious other people are in here too. If Beacon is unreachable it
 * says so and gets out of the way.
 */
export function WorldCard() {
  const beacon = useBeacon();
  const did = beacon.wallet?.account.did ?? null;
  // Picked once per mount: the open challenge, else the next one, else the last.
  const [now] = useState(() => Date.now());
  const def = featuredChallenge(now);
  const next = CHALLENGES.find((c) => c !== def && c.startsAt && Date.parse(c.startsAt) > now);
  const live = useChallenge(def, did);
  const blocked = useBlockedPlayers();
  const phase = challengePhase(def, live.progress, now);
  const feed = recentActivity(live.roomState, did, 2, blocked);
  const status =
    live.state !== 'live'
      ? null
      : phase.kind === 'upcoming'
        ? `Opens in ${formatDuration(phase.startsInMs)}`
        : phase.kind === 'open'
        ? `${formatDuration(phase.endsInMs)} left`
        : phase.kind === 'goal-reached'
          ? live.progress?.allReached
            ? 'Goal reached · rewards unlocked'
            : 'Goal reached · stretch goal next'
          : 'Ended';
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/challenge/[id]', params: { id: def.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${def.title}, community challenge`}
    >
      {({ pressed }) => (
        <Panel style={[styles.card, pressed && { opacity: 0.85 }]}>
          <View style={styles.top}>
            <Text style={[text.kicker, { flexShrink: 1 }]}>COMMUNITY CHALLENGE</Text>
            {status ? <Badge label={status.toUpperCase()} tone={phase.kind === 'goal-reached' ? 'win' : 'mute'} /> : null}
          </View>
          <View style={styles.titleRow}>
            <View style={{ flex: 1 }}>
              <Text style={text.tileTitle}>{def.title}</Text>
              <Text style={text.small}>{def.tagline}</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </View>
          <ChallengeProgress live={live} compact />
          {live.state === 'live' && feed.length ? <ActivityFeed entries={feed} compact /> : null}
          {next ? (
            <Text style={styles.next}>
              Next: {next.title}, opens in {formatDuration(Date.parse(next.startsAt!) - now)}
            </Text>
          ) : null}
        </Panel>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chevron: { color: colors.gold, fontSize: 26, fontWeight: '300', marginTop: -4 },
  next: { color: colors.textMute, fontSize: 12 },
});
