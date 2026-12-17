import { playSound } from '@/audio/sfx';
import { sendContribution, SessionExpiredError } from '@/beacon/challenges';
import type { RunState } from '@/game';
import { useBeacon } from '@/hooks/use-beacon';
import { loadContributions, recordChallengeRun } from '@/storage/collection';
import { colors, formatScore } from '@/theme';
import { haptic } from '@/utils/haptics';
import { scoreCounts, type ChallengeDefinition } from '@/world';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useJoinWorld } from './join-world';
import { backToChallenge, runsLeftWords, useRunsLeft, type RunsLeft } from './challenge-runs';
import { Button, ProgressBar } from './ui';

type Stage = 'idle' | 'sending' | 'sent' | 'failed';

/**
 * The end of a challenge run: one tap adds the score to the community total,
 * right here (joining the World first, the first time). A run under the
 * challenge's minimum can't be added; it says how close it came.
 */
export function ContributeAction({ def, run, onAgain }: { def: ChallengeDefinition; run: RunState; onAgain: () => void }) {
  const beacon = useBeacon();
  const joinWorld = useJoinWorld();
  const [stage, setStage] = useState<Stage>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  const score = Math.floor(run.totalScore);
  const runs = useRunsLeft(def);
  const back = () => backToChallenge(def.id);

  useEffect(() => {
    // Already sent (the results were shown again): say so instead of offering it twice.
    loadContributions(def.id).then((all) => all.some((c) => c.runId === run.id && c.status === 'confirmed') && setStage('sent'));
  }, [def.id, run.id]);

  const contribute = async () => {
    const wallet = await joinWorld(`then add ${formatScore(score)}`);
    if (!wallet) return;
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
        <Button label="SEE THE CHALLENGE" sublabel="community total and rewards" size="lg" onPress={back} />
        <PlayAgain runs={runs} onAgain={onAgain} />
      </Animated.View>
    );
  }

  if (!scoreCounts(def, score)) {
    const min = def.contribution.minScore ?? 0;
    return (
      <>
        <View style={styles.under}>
          <ProgressBar fraction={score / min} color={colors.lose} height={8} style={styles.track} />
          <Text style={styles.min}>{formatScore(min)}</Text>
        </View>
        <Text style={styles.bad}>
          Runs under {formatScore(min)} don’t count toward the goal.{score >= min * 0.8 ? ` So close: ${formatScore(min - score)} more.` : ''}
        </Text>
        <PlayAgain runs={runs} onAgain={onAgain} primary />
        <Button label="Back to the challenge" variant="secondary" onPress={back} />
      </>
    );
  }

  return (
    <>
      <Button
        label={stage === 'sending' ? 'ADDING…' : stage === 'failed' ? 'TRY AGAIN' : `ADD ${formatScore(score)}`}
        sublabel={stage === 'idle' ? `to ${def.title}` : undefined}
        size="lg"
        disabled={stage === 'sending'}
        onPress={contribute}
      />
      {problem ? (
        <Text style={styles.bad}>
          Couldn’t add it: {problem} Your run is saved, so you can also send it later from the challenge screen.
        </Text>
      ) : (
        <Text style={styles.body}>
          {def.contribution.minScore
            ? `Every run of ${formatScore(def.contribution.minScore)} or more counts toward the community goal.`
            : 'Every run counts toward the community goal, win or lose.'}
        </Text>
      )}
      <PlayAgain runs={runs} onAgain={onAgain} disabled={stage === 'sending'} />
    </>
  );
}

/** Another challenge run, with today's runs left; none left, it says when they come back. */
function PlayAgain({ runs, onAgain, primary, disabled }: { runs: RunsLeft | null; onAgain: () => void; primary?: boolean; disabled?: boolean }) {
  const none = runs?.left === 0;
  return (
    <Button
      label={none ? 'Back tomorrow' : 'Play the challenge again'}
      variant={primary ? 'primary' : 'secondary'}
      sublabel={runs ? runsLeftWords(runs) : undefined}
      pips={runs ?? undefined}
      disabled={disabled || none}
      onPress={onAgain}
    />
  );
}

const styles = StyleSheet.create({
  col: { gap: 10, alignSelf: 'stretch' },
  ok: { color: colors.win, fontSize: 16, fontWeight: '900', textAlign: 'center' },
  body: { color: colors.textDim, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  bad: { color: colors.lose, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  under: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'stretch' },
  // Outlined: the bare track would vanish on the dark overlay.
  track: { flex: 1, borderWidth: 1, borderColor: colors.line },
  min: { color: colors.goldEdge, fontSize: 12, fontWeight: '900', fontVariant: ['tabular-nums'] },
});
