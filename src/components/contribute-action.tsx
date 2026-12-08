import { playSound } from '@/audio/sfx';
import { sendContribution, SessionExpiredError } from '@/beacon/challenges';
import type { RunState } from '@/game';
import { useBeacon } from '@/hooks/use-beacon';
import { loadContributions, recordChallengeRun } from '@/storage/collection';
import { colors, formatScore } from '@/theme';
import { haptic } from '@/utils/haptics';
import type { ChallengeDefinition } from '@/world';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useAgreeToTerms } from './terms';
import { Button } from './ui';

type Stage = 'idle' | 'sending' | 'sent' | 'failed';

/**
 * The end of a challenge run: one tap adds the score to the community total,
 * right here. Only a browser whose identity is locked (or not made yet) goes
 * to the challenge screen first, which sends the run once it's unlocked.
 */
export function ContributeAction({ def, run, onAgain }: { def: ChallengeDefinition; run: RunState; onAgain: () => void }) {
  const beacon = useBeacon();
  const agreeToTerms = useAgreeToTerms();
  const [stage, setStage] = useState<Stage>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  const score = Math.floor(run.totalScore);

  useEffect(() => {
    beacon.probe();
    // Already sent (the results were shown again): say so instead of offering it twice.
    loadContributions(def.id).then((all) => all.some((c) => c.runId === run.id && c.status === 'confirmed') && setStage('sent'));
  }, [beacon, def.id, run.id]);

  const openChallenge = (send?: boolean) =>
    // Back to the challenge screen already in the stack (or open it), never a second copy.
    router.dismissTo({ pathname: '/challenge/[id]', params: send ? { id: def.id, send: run.id } : { id: def.id } });

  const contribute = async () => {
    const wallet = beacon.requireWallet();
    if (!wallet) return openChallenge(true);
    if (!(await agreeToTerms())) return;
    setStage('sending');
    setProblem(null);
    try {
      await recordChallengeRun(def, run); // usually done already; never send before it's on disk
      await sendContribution(def, wallet, run.id);
      haptic.success();
      playSound('contribute');
      setStage('sent');
    } catch (err) {
      if (err instanceof SessionExpiredError) beacon.sessionExpired();
      haptic.fail();
      setProblem(err instanceof Error ? err.message : String(err));
      setStage('failed');
    }
  };

  if (stage === 'sent') {
    return (
      <Animated.View entering={FadeIn.duration(250)} style={styles.col}>
        <Text style={styles.ok}>
          ✓ Added {formatScore(score)} to {def.title}.
        </Text>
        <Button label="SEE THE CHALLENGE" sublabel="community total and rewards" size="lg" onPress={() => openChallenge()} />
        <Button label="Play the challenge again" variant="secondary" onPress={onAgain} />
      </Animated.View>
    );
  }

  const first =
    beacon.status === 'locked' ? 'unlock your Beacon identity first' : beacon.status === 'none' || beacon.status === 'unsupported' ? 'create a Beacon identity first' : null;
  return (
    <>
      <Button
        label={stage === 'sending' ? 'ADDING…' : stage === 'failed' ? 'TRY AGAIN' : `ADD ${formatScore(score)}`}
        sublabel={stage === 'idle' ? (first ? `to ${def.title} · ${first}` : `to ${def.title}`) : undefined}
        size="lg"
        disabled={stage === 'sending'}
        onPress={contribute}
      />
      {problem ? (
        <Text style={styles.bad}>
          Couldn’t add it: {problem} Your run is saved, so you can also send it later from the challenge screen.
        </Text>
      ) : (
        <Text style={styles.body}>Every run counts toward the community goal, win or lose.</Text>
      )}
      <Button label="Play the challenge again" variant="secondary" disabled={stage === 'sending'} onPress={onAgain} />
    </>
  );
}

const styles = StyleSheet.create({
  col: { gap: 10, alignSelf: 'stretch' },
  ok: { color: colors.win, fontSize: 16, fontWeight: '900', textAlign: 'center' },
  body: { color: colors.textDim, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  bad: { color: colors.lose, fontSize: 13, textAlign: 'center', lineHeight: 19 },
});
