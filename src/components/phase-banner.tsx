import { variantCardName } from '@/utils/names';
import { colors, formatScore } from '@/theme';
import { formatDuration, type ChallengePhase, type ChallengeProgress, type RewardTier } from '@/world';
import { StyleSheet, Text } from 'react-native';
import { Panel } from './ui';

/** "Neon A♠" for a reward tier's card. */
export function tierCardName(tier: RewardTier): string {
  return variantCardName(tier.card.variant, tier.card);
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
          body: `Everyone gets the same deck. At ${formatScore(tiers[0].goal)} every contributor can claim a ${tierCardName(tiers[0])}.`,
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
                ? `Stretch goal: ${formatScore(nextLocked.goal)} unlocks a ${tierCardName(nextLocked)} for every contributor. ${pct}% there.`
                : `Every contributor can claim their cards. Still time to join: one run makes you eligible.`,
            }
          : { color: colors.textMute, title: 'ENDED', body: 'This challenge is over. Contributors can still claim their rewards.' };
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
