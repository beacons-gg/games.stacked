import { variantCardName } from '@/utils/names';
import { colors, formatScore } from '@/theme';
import { formatDuration, type ChallengePhase, type ChallengeProgress, type RewardTier } from '@/world';
import { StyleSheet, Text } from 'react-native';
import { Panel } from './ui';

/** "Neon A♠" for a reward tier's card. */
export function tierCardName(tier: RewardTier): string {
  return variantCardName(tier.card.variant, tier.card);
}

/** "a Neon A♠ for the first 200 contributors to claim": what reaching a tier's goal gives. */
export function tierOffer(tier: RewardTier): string {
  return `a ${tierCardName(tier)} for the first ${tier.supply} contributors to claim`;
}

/** One line that says where the challenge is and what to do now. */
export function PhaseBanner({ phase, progress, tiers }: { phase: ChallengePhase; progress: ChallengeProgress | null; tiers: RewardTier[] }) {
  const pct = Math.floor((progress?.fraction ?? 0) * 100);
  const nextLocked = progress?.tiers.find((t) => !t.reached)?.tier;
  const { color, title, body } =
    phase.kind === 'upcoming'
      ? {
          color: colors.gold,
          title: `OPENS IN ${formatDuration(phase.startsInMs).toUpperCase()}`,
          body: `Everyone gets the same deck. At ${formatScore(tiers[0].goal)}, ${tierOffer(tiers[0])}.`,
        }
      : phase.kind === 'open'
        ? {
            color: colors.accent,
            title: `OPEN · ${formatDuration(phase.endsInMs)} LEFT`,
            body: `The community is ${pct}% of the way there. Every run you finish adds to it.`,
          }
        : phase.kind === 'goal-reached'
          ? {
              color: colors.win,
              title: `GOAL REACHED · ${formatDuration(phase.endsInMs)} LEFT`,
              body: nextLocked
                ? `Stretch goal: ${formatScore(nextLocked.goal)} unlocks ${tierOffer(nextLocked)}. ${pct}% there.`
                : `Contributors can claim their cards, while they last. Still time to join: one run makes you eligible.`,
            }
          : { color: colors.textMute, title: 'ENDED', body: 'This challenge is over. Contributors can still claim the cards they unlocked, while they last.' };
  return (
    <Panel style={[styles.banner, { borderColor: color }]}>
      <Text style={[styles.title, { color }]}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
    </Panel>
  );
}

const styles = StyleSheet.create({
  banner: { borderWidth: 2, gap: 4 },
  title: { fontSize: 13, fontWeight: '900', letterSpacing: 1.5 },
  body: { color: colors.textDim, fontSize: 14, lineHeight: 20 },
});
