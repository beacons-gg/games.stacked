import type { GameData, PlayingCard, ScoreResult, ScoreStep } from '@/game';
import type { ScoringAnimation } from '@/hooks/use-scoring';
import { colors, formatMult, formatScore, textGlyphs, radius, titleStyle } from '@/theme';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { Burst, CountUp, FloatingPopup } from './effects';
import { pop } from './motion';
import { PlayingCardView } from './playing-card';

function Bumper({
  value,
  color,
  label,
  align,
  ink,
  slam = 0,
}: {
  value: string;
  color: string;
  /** Text colour on the fill. */
  ink: string;
  label: string;
  align: 'left' | 'right';
  slam?: number;
}) {
  const scale = useSharedValue(1);
  const lastSlam = useRef(slam);
  useEffect(() => {
    // ×Mult gets a much bigger hit than an ordinary change.
    const isSlam = slam > lastSlam.current;
    lastSlam.current = slam;
    scale.value = isSlam ? pop(1.3, 90, 220) : pop(1.06, 60, 120);
  }, [value, slam, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View
      style={[styles.box, { backgroundColor: color, alignItems: align === 'left' ? 'flex-end' : 'flex-start' }, style]}
    >
      <Text style={[styles.boxLabel, { color: ink }]}>{label}</Text>
      <Text style={[styles.boxValue, { color: ink }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </Animated.View>
  );
}

/** What a scoring step did, in words ("+10 chips  +2 mult"). */
export function stepText(step: ScoreStep): string | null {
  if (step.event === 'shatter') return 'gone for this run';
  const parts: string[] = [];
  if (step.chips) parts.push(`+${step.chips} chips`);
  if (step.mult) parts.push(`+${formatMult(step.mult)} mult`);
  if (step.xmult) parts.push(`×${formatMult(step.xmult)} mult`);
  return parts.length ? parts.join('  ') : null;
}

interface Props {
  /** Confetti when the total lands (round-clearing or big hand). */
  celebrate?: boolean;
  data: GameData;
  preview: ScoreResult | null;
  scoring: ScoringAnimation | null;
  cardWidth: number;
  onSkip: () => void;
  hint: string;
}

/** The centre of the table: hand preview, and the step-by-step scoring sequence. */
function useShake(trigger: number) {
  const x = useSharedValue(0);
  useEffect(() => {
    if (trigger > 0)
      x.value = withSequence(
        withTiming(-4, { duration: 40 }),
        withTiming(4, { duration: 40 }),
        withTiming(0, { duration: 40 }),
      );
  }, [trigger, x]);
  return useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
}

/** The colour and short text of what a scoring step did (\u00d7 Mult, + Mult, + Chips). */
export function stepColor(step: ScoreStep): string {
  if (step.event === 'shatter') return colors.lose;
  if (step.event === 'lucky') return colors.win;
  return step.xmult ? colors.gold : step.mult ? colors.mult : colors.chips;
}

export function stepShort(step: ScoreStep): string | null {
  if (step.event === 'shatter') return 'Shattered!';
  if (step.event === 'lucky') return `Lucky! +${step.chips ?? 0}`;
  if (step.xmult) return `×${formatMult(step.xmult)}`;
  if (step.mult) return `+${formatMult(step.mult)} Mult`;
  if (step.chips) return `+${step.chips}`;
  return null;
}

export function ScoreTable({ data, preview, scoring, cardWidth, onSkip, hint, celebrate }: Props) {
  const xmultSteps = scoring ? scoring.result.steps.slice(0, scoring.step + 1).filter((st) => st.xmult).length : 0;
  const shake = useShake(xmultSteps);
  if (scoring) {
    const { result, step } = scoring;
    const done = step >= result.steps.length;
    const current = result.steps[Math.min(step, result.steps.length - 1)];
    const scoringIds = new Set(result.scoringCards.map((c) => c.id));
    const text = !done ? stepText(current) : null;
    // Pulse counter per card: how many steps so far touched it.
    const pulses = (card: PlayingCard) => result.steps.slice(0, step + 1).filter((s) => s.cardId === card.id).length;
    // A Glass card that has shattered stays on the table as a broken shell.
    const broken = new Set(result.steps.slice(0, step + 1).filter((s) => s.event === 'shatter').map((s) => s.cardId));
    return (
      <Pressable style={styles.table} onPress={onSkip} accessibilityLabel="Skip scoring animation">
        <Animated.View style={[styles.table, shake]}>
          <Text style={styles.handName}>{result.handName.toUpperCase()}</Text>
          <View style={styles.playedRow}>
            {result.played.map((card) => {
              const popup = !done && current.cardId === card.id ? stepShort(current) : null;
              return (
                <View key={card.id} style={broken.has(card.id) ? styles.shattered : undefined}>
                  <PlayingCardView
                    card={card}
                    width={cardWidth}
                    dimmed={!scoringIds.has(card.id) || broken.has(card.id)}
                    pulse={pulses(card)}
                  />
                  {popup ? <FloatingPopup key={step} text={popup} color={stepColor(current)} /> : null}
                </View>
              );
            })}
          </View>
          <View style={styles.stepLine}>
            {text ? (
              <Animated.View key={step} entering={FadeIn.duration(120)} style={styles.stepPill}>
                <Text style={styles.stepSource}>{textGlyphs(current.label)}</Text>
                <Text
                  style={[
                    styles.stepValue,
                    { color: stepColor(current) },
                  ]}
                >
                  {text}
                </Text>
              </Animated.View>
            ) : null}
          </View>
          <View style={styles.boxes}>
            <Bumper value={formatScore(current.chipsAfter)} color={colors.chips} ink={colors.onChips} label="CHIPS" align="left" />
            <Text style={styles.times}>×</Text>
            <Bumper
              value={formatMult(current.multAfter)}
              color={colors.multFill}
              ink={colors.onMult}
              label="MULT"
              align="right"
              slam={xmultSteps}
            />
          </View>
          <View style={styles.totalLine}>
            {done ? (
              <Animated.View entering={FadeIn.duration(160)}>
                <CountUp value={result.score} format={(n) => `+${formatScore(n)}`} style={styles.total} />
                {celebrate ? <Burst count={22} distance={150} /> : null}
              </Animated.View>
            ) : null}
          </View>
        </Animated.View>
      </Pressable>
    );
  }

  if (preview) {
    const def = data.hands[preview.handType];
    return (
      <View style={styles.table}>
        <Animated.Text key={def.id} entering={FadeIn.duration(120)} style={styles.handName}>
          {def.name.toUpperCase()}
        </Animated.Text>
        <Text style={styles.sub}>
          {preview.scoringCards.length} of {preview.played.length} card{preview.played.length > 1 ? 's' : ''} score
        </Text>
        <View style={styles.boxes}>
          <Bumper value={String(def.chips)} color={colors.chips} ink={colors.onChips} label="CHIPS" align="left" />
          <Text style={styles.times}>×</Text>
          <Bumper value={String(def.mult)} color={colors.multFill} ink={colors.onMult} label="MULT" align="right" />
        </View>
        <Text style={styles.hint}>Special cards apply when you play</Text>
      </View>
    );
  }

  return (
    <View style={styles.table}>
      <Text style={styles.hint}>{hint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  shattered: { transform: [{ rotate: '-6deg' }, { translateY: 6 }] },
  table: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 8, minHeight: 200 },
  handName: { color: colors.text, fontSize: 26, letterSpacing: 2, textAlign: 'center', ...titleStyle() },
  sub: { color: colors.textDim, fontSize: 13, fontWeight: '600' },
  // Headroom above the cards: popups float up into it, clear of the hand name.
  playedRow: { flexDirection: 'row', gap: 6, marginTop: 30, marginBottom: 4 },
  stepLine: { height: 30, justifyContent: 'center' },
  stepPill: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    backgroundColor: colors.panelHi,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: colors.line,
  },
  stepSource: { color: colors.text, fontWeight: '800', fontSize: 13 },
  stepValue: { fontWeight: '900', fontSize: 13 },
  boxes: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  box: { minWidth: 104, borderRadius: radius, paddingHorizontal: 12, paddingVertical: 6 },
  boxLabel: { opacity: 0.65, fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  boxValue: { fontSize: 30, fontWeight: '900', fontVariant: ['tabular-nums'] },
  times: { color: colors.text, fontSize: 28, fontWeight: '900' },
  totalLine: { height: 46, justifyContent: 'center' },
  total: { color: colors.gold, fontSize: 40, fontWeight: '900', letterSpacing: 1 },
  hint: { color: colors.textMute, fontSize: 14, fontWeight: '600', textAlign: 'center', paddingHorizontal: 20 },
});
