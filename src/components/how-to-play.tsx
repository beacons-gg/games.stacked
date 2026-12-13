import { DEFAULT_GAME_DATA as data } from '@/game';
import { colors } from '@/theme';
import { StyleSheet, Text } from 'react-native';
import { text } from './layout';
import { Panel } from './ui';

const ROUNDS = data.rules.roundTargets.length;

/** Arcade in three steps. */
export function HowToPlaySteps() {
  return (
    <>
      <Text style={text.body}>
        <Text style={styles.step}>1.</Text> Tap up to 5 cards and play a poker hand.
      </Text>
      <Text style={text.body}>
        <Text style={styles.step}>2.</Text> Score = <Text style={{ color: colors.chips, fontWeight: '900' }}>chips</Text> ×{' '}
        <Text style={{ color: colors.mult, fontWeight: '900' }}>multiplier</Text>. Beat the target in 3 plays.
      </Text>
      <Text style={text.body}>
        <Text style={styles.step}>3.</Text> Clear a round, pick a bonus card, and stack them across {ROUNDS} rounds.
      </Text>
    </>
  );
}

/** On Play until the first run. */
export function HowToPlay() {
  return (
    <Panel style={styles.how}>
      <Text style={text.kicker}>HOW TO PLAY</Text>
      <HowToPlaySteps />
    </Panel>
  );
}

const styles = StyleSheet.create({
  how: { gap: 6 },
  step: { color: colors.gold, fontWeight: '900' },
});
