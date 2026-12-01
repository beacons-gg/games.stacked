/**
 * The selected cards' score, step by step, before playing them: the hand's
 * base value, each scoring card, each card variant and special card, and the
 * total. Chance effects (Lucky, Glass, Glitch, Chaos) aren't counted; they're
 * listed under Luck, so the breakdown never gives away how the luck will fall.
 * The table itself only shows the base values: this is the opt-in detail.
 */
import { breakdownHand, cardLabel, type GameData, type RunState } from '@/game';
import { stepColor, stepText } from '@/components/score-table';
import { colors, formatMult, formatScore, textGlyphs, titleStyle } from '@/theme';
import { StyleSheet, Text, View } from 'react-native';

export function HandBreakdown({ data, run, selected }: { data: GameData; run: RunState; selected: readonly string[] }) {
  const breakdown = run.phase === 'playing' && selected.length ? breakdownHand(data, run, selected) : null;
  if (!breakdown) return <Text style={styles.empty}>Select cards in your hand to see what they’d score, step by step.</Text>;

  const { result, chances } = breakdown;
  const [base, ...steps] = result.steps;
  const def = data.hands[result.handType];
  const idle = result.played.filter((c) => !result.scoringCards.includes(c));
  const needed = run.targetScore - run.roundScore;
  const scoreAttack = !!run.challenge?.scoreAttack;

  return (
    <View style={styles.wrap}>
      <View>
        <Text style={styles.hand}>{def.name.toUpperCase()}</Text>
        <Text style={styles.sub}>
          {result.scoringCards.length} of {result.played.length} card{result.played.length > 1 ? 's' : ''} score
          {idle.length ? ` · ${textGlyphs(idle.map(cardLabel).join(' '))} ${idle.length > 1 ? 'don’t' : 'doesn’t'}` : ''}
        </Text>
      </View>

      <View style={styles.steps}>
        <Row label={base.label} value={`${base.chipsAfter} chips × ${formatMult(base.multAfter)} mult`} color={colors.textDim} />
        {steps.map((s, i) => (
          <Row key={i} label={textGlyphs(s.label)} value={stepText(s) ?? ''} color={stepColor(s)} />
        ))}
      </View>

      <View style={styles.total}>
        <Text style={styles.totalSum}>
          <Text style={{ color: colors.chips }}>{formatScore(Math.floor(result.chips))}</Text>
          <Text style={styles.times}> × </Text>
          <Text style={{ color: colors.mult }}>{formatMult(result.mult)}</Text>
          <Text style={styles.times}> = </Text>
        </Text>
        <Text style={styles.score}>{formatScore(result.score)}</Text>
      </View>
      {scoreAttack ? null : (
        <Text style={[styles.verdict, result.score >= needed && { color: colors.win }]}>
          {result.score >= needed ? 'Clears the round' : `${formatScore(needed - result.score)} short of the target after this hand`}
          {chances.length ? ' (without luck)' : ''}
        </Text>
      )}

      {chances.length ? (
        <View style={styles.luck}>
          <Text style={styles.heading}>LUCK · NOT COUNTED ABOVE</Text>
          {chances.map((c) => (
            <Text key={`${c.source}:${c.cardId ?? ''}`} style={styles.chance}>
              <Text style={styles.chanceName}>{textGlyphs(c.name)}: </Text>
              {textGlyphs(c.description)}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Row({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.value, { color }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  empty: { color: colors.textDim, fontSize: 14, lineHeight: 20, textAlign: 'center', paddingVertical: 24 },
  hand: { color: colors.text, fontSize: 22, letterSpacing: 2, ...titleStyle() },
  sub: { color: colors.textDim, fontSize: 13, marginTop: 2 },
  steps: { gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 3 },
  label: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '700' },
  value: { fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
  total: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'flex-end', borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10 },
  totalSum: { fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  times: { color: colors.textMute },
  score: { color: colors.text, fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums'] },
  verdict: { color: colors.textDim, fontSize: 13, textAlign: 'right', marginTop: -8 },
  luck: { gap: 6 },
  heading: { color: colors.textMute, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  chance: { color: colors.textDim, fontSize: 13, lineHeight: 18 },
  chanceName: { color: colors.text, fontWeight: '800' },
});
