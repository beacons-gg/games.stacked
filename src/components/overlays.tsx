import { getUpgrade, totalRounds, type GameData, type RunState } from '@/game';
import type { RunEnd } from '@/hooks/use-game';
import { colors, formatScore, titleStyle } from '@/theme';
import { formatClock } from '@/world';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { Burst } from './effects';
import { Button, Panel } from './ui';
import { UpgradeCard, UpgradeChip } from './upgrade-card';

/** A full-screen overlay over a run or a Street Deal day: its content in a centred, scrolling column. */
export function Overlay({ children }: { children: ReactNode }) {
  return (
    <Animated.View entering={FadeIn.duration(180)} style={styles.backdrop} accessibilityViewIsModal>
      <ScrollView contentContainerStyle={styles.scroll} style={styles.scrollView}>
        <View style={styles.sheet}>{children}</View>
      </ScrollView>
    </Animated.View>
  );
}

export function UpgradeOffer({
  data,
  run,
  onPick,
}: {
  data: GameData;
  run: RunState;
  onPick: (id: string | null) => void;
}) {
  return (
    <Overlay>
      <View>
        <Animated.Text entering={FadeIn.duration(200)} style={styles.kicker}>
          ROUND {run.round} CLEARED
        </Animated.Text>
        <Burst count={20} distance={140} />
      </View>
      <Text style={styles.title}>Pick a bonus card</Text>
      <Text style={styles.body}>
        It stays active for the rest of this run. Bonus cards apply left to right.
      </Text>
      {run.offerBoost ? <Text style={styles.boost}>✦ Your Glass shattered: a rarer offer than usual.</Text> : null}
      <View style={styles.offer}>
        {(run.offer ?? []).map((id, i) => (
          <Animated.View key={id} entering={FadeInDown.delay(100 + i * 70).duration(220)}>
            <UpgradeCard upgrade={getUpgrade(data, id)} onPress={() => onPick(id)} />
          </Animated.View>
        ))}
      </View>
      <Button label="Skip" variant="ghost" onPress={() => onPick(null)} />
    </Overlay>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Panel style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </Panel>
  );
}

export function RunResults({
  data,
  run,
  end,
  onAgain,
  onHome,
  challenge,
}: {
  data: GameData;
  run: RunState;
  end: RunEnd | null;
  onAgain: () => void;
  onHome: () => void;
  /** Challenge runs: what to do with the result (send it to the shared total) instead of PLAY AGAIN. */
  challenge?: ReactNode;
}) {
  // A raid run has no target: it ends when the hands run out, and its score goes to the raid.
  const raid = !!run.challenge?.scoreAttack;
  const won = run.phase === 'won' && !raid;
  const best = run.stats.bestHand;
  return (
    <Overlay>
      <Animated.Text
        entering={FadeIn.duration(220)}
        style={[styles.result, { color: raid ? colors.gold : won ? colors.win : colors.lose }]}
      >
        {raid ? 'RAID RUN' : won ? 'STACKED!' : 'BUSTED'}
      </Animated.Text>
      {won ? (
        <View>
          <Burst count={30} distance={190} />
        </View>
      ) : null}
      <Text style={styles.body}>
        {raid
          ? 'Every hand counted. Your score goes to the raid.'
          : won
            ? `You cleared all ${totalRounds(data, run)} rounds.`
            : `Round ${run.round}: ${formatScore(run.roundScore)} of ${formatScore(run.targetScore)}.`}
      </Text>
      <Text style={styles.scoreLabel}>FINAL SCORE</Text>
      <Text style={styles.score}>{formatScore(run.totalScore)}</Text>
      {end?.newBest ? (
        <Animated.Text entering={FadeIn.delay(250).duration(200)} style={styles.newBest}>
          ★ NEW PERSONAL BEST ★
        </Animated.Text>
      ) : null}
      {end?.passEarned ? (
        <Animated.Text entering={FadeIn.delay(350).duration(200)} style={styles.newBest}>
          ★ RAID PASS EARNED ★
        </Animated.Text>
      ) : null}
      <View style={styles.stats}>
        {raid ? (
          <Stat label="Hands" value={String(run.stats.handsPlayed)} />
        ) : (
          <Stat label="Rounds" value={`${run.roundsCleared}/${totalRounds(data, run)}`} />
        )}
        <Stat label="Best hand" value={best ? formatScore(best.score) : '–'} />
        <Stat label="Time" value={run.stats.endedAt ? formatClock(run.stats.endedAt - run.stats.startedAt) : '–'} />
      </View>
      {best ? <Text style={styles.body}>Top combination: {data.hands[best.handType].name}</Text> : null}
      {run.upgrades.length ? (
        <View style={styles.upgrades}>
          {run.upgrades.map((id) => (
            <UpgradeChip key={id} upgrade={getUpgrade(data, id)} size={52} />
          ))}
        </View>
      ) : null}
      {challenge ? (
        <View style={[styles.again, { gap: 10 }]}>{challenge}</View>
      ) : (
        <Button label="PLAY AGAIN" size="lg" onPress={onAgain} style={styles.again} />
      )}
      <Button label="Home" variant="ghost" onPress={onHome} />
    </Overlay>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.scrim, zIndex: 10 },
  scrollView: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 16 },
  sheet: { width: '100%', maxWidth: 480, alignSelf: 'center', alignItems: 'stretch', gap: 10 },
  kicker: { color: colors.gold, fontSize: 15, fontWeight: '900', letterSpacing: 3, textAlign: 'center' },
  title: { color: colors.text, fontSize: 28, textAlign: 'center', ...titleStyle() },
  body: { color: colors.textDim, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  boost: { color: colors.gold, fontSize: 13, fontWeight: '800', textAlign: 'center' },
  offer: { gap: 10, marginVertical: 8 },
  result: { fontSize: 52, letterSpacing: 3, textAlign: 'center', ...titleStyle('black') },
  scoreLabel: { color: colors.textMute, fontSize: 12, fontWeight: '900', letterSpacing: 2, textAlign: 'center', marginTop: 8 },
  score: { color: colors.gold, fontSize: 48, fontWeight: '900', textAlign: 'center', fontVariant: ['tabular-nums'] },
  newBest: { color: colors.gold, fontSize: 14, fontWeight: '900', letterSpacing: 2, textAlign: 'center' },
  stats: { flexDirection: 'row', gap: 8, marginTop: 6 },
  stat: { flex: 1, padding: 10, alignItems: 'center' },
  statLabel: { color: colors.textMute, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  statValue: { color: colors.text, fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'] },
  upgrades: { flexDirection: 'row', gap: 6, justifyContent: 'center', flexWrap: 'wrap' },
  again: { marginTop: 10 },
});
