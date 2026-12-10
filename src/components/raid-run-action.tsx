import { playSound } from '@/audio/sfx';
import { RaidClosedError, sendPendingRaidScores } from '@/beacon/raids';
import { queueRaidScore } from '@/storage/raids';
import { SessionExpiredError } from '@/beacon/trust';
import type { RunState } from '@/game';
import { useBeacon } from '@/hooks/use-beacon';
import { colors, formatScore } from '@/theme';
import { haptic } from '@/utils/haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useJoinWorld } from './join-world';
import { Button } from './ui';

const backToRaid = (id: string) =>
  // Back to the raid screen already in the stack (or open it), never a second copy.
  router.dismissTo({ pathname: '/raid/[id]', params: { id } });

/**
 * The end of a raid run: the score goes to the raid straight away (the raid
 * only lasts 20 minutes), then play another or go back to the raid. Sending
 * again is harmless: a run always makes the same item.
 */
export function RaidRunAction({ raidId, run, onAgain }: { raidId: string; run: RunState; onAgain: () => void }) {
  const beacon = useBeacon();
  const joinWorld = useJoinWorld();
  const [stage, setStage] = useState<'sending' | 'sent' | 'failed'>('sending');
  const [problem, setProblem] = useState<string | null>(null);
  const score = Math.floor(run.roundScore);

  /** Send the score; the outcome is applied by `show`, so the effect below only starts it. */
  const attempt = useCallback(async (): Promise<string | null> => {
    // Queued when the run ended (src/hooks/use-game.ts); again here in case that write hasn't landed.
    await queueRaidScore(raidId, run.id, score).catch(() => {});
    const wallet = beacon.requireWallet();
    if (!wallet) return 'Your identity is locked. Tap TRY AGAIN to unlock it: your score is kept until then.';
    const failure = await sendPendingRaidScores(wallet, { raidId, runId: run.id });
    if (!failure) return null;
    if (failure instanceof SessionExpiredError) beacon.sessionExpired();
    if (failure instanceof RaidClosedError) return failure.message;
    // Still queued: the raid screen and Home send it again.
    return `${failure.message} Your score is kept and goes to the raid next time you open it.`;
  }, [beacon, raidId, run.id, score]);

  const show = useCallback((failure: string | null) => {
    if (failure) haptic.fail();
    else {
      haptic.success();
      playSound('contribute');
    }
    setProblem(failure);
    setStage(failure ? 'failed' : 'sent');
  }, []);

  const retry = async () => {
    // A browser session that expired during the run: unlock (the join-world sheet), then send.
    if (!(await joinWorld('then send your score'))) return;
    setStage('sending');
    setProblem(null);
    attempt().then(show);
  };

  useEffect(() => {
    attempt().then(show);
    // Once per finished run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.id]);

  if (stage === 'sent') {
    return (
      <Animated.View entering={FadeIn.duration(250)} style={styles.col}>
        <Text style={styles.ok}>✓ {formatScore(score)} hit the House.</Text>
        <Button label="PLAY AGAIN" sublabel="another raid run: every run adds to the party’s total" size="lg" onPress={onAgain} />
        <Button label="Back to the raid" variant="secondary" onPress={() => backToRaid(raidId)} />
      </Animated.View>
    );
  }
  return (
    <>
      {stage === 'sending' ? <Text style={styles.body}>Adding {formatScore(score)} to the raid…</Text> : null}
      {problem ? <Text style={styles.problem}>{problem}</Text> : null}
      {stage === 'failed' ? <Button label="TRY AGAIN" size="lg" onPress={retry} /> : null}
      <Button label="Back to the raid" variant="secondary" onPress={() => backToRaid(raidId)} />
    </>
  );
}

const styles = StyleSheet.create({
  col: { gap: 10, alignSelf: 'stretch' },
  ok: { color: colors.win, fontSize: 16, fontWeight: '900', textAlign: 'center' },
  body: { color: colors.textDim, fontSize: 14, textAlign: 'center' },
  problem: { color: colors.lose, fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
