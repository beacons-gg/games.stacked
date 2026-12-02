import { useBeacon } from '@/hooks/use-beacon';
import { useChallenge } from '@/hooks/use-challenge';
import { useBlockedPlayers } from '@/storage/blocked';
import { colors, formatScore } from '@/theme';
import { CHALLENGES, challengePhase, featuredChallenge, formatDuration, recentActivity, type ChallengeDefinition, type ChallengePhase, type ChallengeProgress as Progress } from '@/world';
import { router } from 'expo-router';
import { memo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ActivityFeed } from './activity-feed';
import { ChallengeProgress } from './challenge-progress';
import { Badge, text } from './layout';
import { tierCardName } from './phase-banner';
import { Panel } from './ui';

/** A challenge's status as a badge: "12D 1H LEFT", "GOAL REACHED", "STRETCH GOAL NEXT", "OPENS IN 12D 1H", "ENDED". */
function challengeStatus(phase: ChallengePhase, progress?: Progress | null): { label: string; tone: 'gold' | 'win' | 'mute' } {
  if (phase.kind === 'upcoming') return { label: `OPENS IN ${formatDuration(phase.startsInMs).toUpperCase()}`, tone: 'mute' };
  if (phase.kind === 'open') return { label: `${formatDuration(phase.endsInMs).toUpperCase()} LEFT`, tone: 'gold' };
  if (phase.kind === 'goal-reached') return { label: progress && !progress.allReached ? 'STRETCH GOAL NEXT' : 'GOAL REACHED', tone: 'win' };
  return { label: 'ENDED', tone: 'mute' };
}

/**
 * A community challenge as a card (Home, Discover): its status, title and
 * tagline, then the live total and who just played. Only a `live` card
 * follows the challenge's room (one subscription per card on screen), so a
 * list shows the open challenge live and the others as they're defined.
 */
export const ChallengeCard = memo(function ChallengeCard({ def, live, footer }: { def: ChallengeDefinition; live?: boolean; footer?: ReactNode }) {
  return live ? (
    <LiveChallengeCard def={def} footer={footer} />
  ) : (
    <ChallengeFrame def={def} status={challengeStatus(challengePhase(def, null))}>
      <Text style={text.small}>
        Goal {formatScore(def.rewards[0].goal)} · a {tierCardName(def.rewards[0])} for every contributor
      </Text>
      {footer}
    </ChallengeFrame>
  );
});

function LiveChallengeCard({ def, footer }: { def: ChallengeDefinition; footer?: ReactNode }) {
  const did = useBeacon().wallet?.account.did ?? null;
  const live = useChallenge(def, did);
  const blocked = useBlockedPlayers();
  const phase = challengePhase(def, live.progress);
  const feed = recentActivity(live.roomState, did, 2, blocked);
  return (
    // The badge waits for the room: until then the definition's dates alone could say the wrong thing.
    <ChallengeFrame def={def} status={live.state === 'live' ? challengeStatus(phase, live.progress) : null}>
      <ChallengeProgress live={live} phase={phase} compact />
      {live.state === 'live' && feed.length ? <ActivityFeed entries={feed} compact /> : null}
      {footer}
    </ChallengeFrame>
  );
}

function ChallengeFrame({ def, status, children }: { def: ChallengeDefinition; status: ReturnType<typeof challengeStatus> | null; children: ReactNode }) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/challenge/[id]', params: { id: def.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${def.title}, community challenge${status ? `, ${status.label.toLowerCase()}` : ''}`}
    >
      {({ pressed }) => (
        <Panel style={[styles.card, pressed && { opacity: 0.85 }]}>
          <View style={styles.top}>
            <Text style={[text.kicker, { flexShrink: 1 }]} numberOfLines={1}>
              COMMUNITY CHALLENGE
            </Text>
            {status ? <Badge label={status.label} tone={status.tone} /> : null}
          </View>
          <View style={styles.titleRow}>
            <View style={{ flex: 1 }}>
              <Text style={text.tileTitle}>{def.title}</Text>
              <Text style={text.small}>{def.tagline}</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </View>
          {children}
        </Panel>
      )}
    </Pressable>
  );
}

/** Home's way into the World: the featured challenge, live, and when the next one opens. */
export function WorldCard() {
  // Picked once per mount: the open challenge, else the next one, else the last.
  const [now] = useState(() => Date.now());
  const def = featuredChallenge(now);
  const next = CHALLENGES.find((c) => c !== def && c.startsAt && Date.parse(c.startsAt) > now);
  return (
    <ChallengeCard
      def={def}
      live
      footer={next ? <Text style={styles.next}>Next: {next.title}, opens in {formatDuration(Date.parse(next.startsAt!) - now)}</Text> : null}
    />
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chevron: { color: colors.gold, fontSize: 26, fontWeight: '300', marginTop: -4 },
  next: { color: colors.textMute, fontSize: 12 },
});
