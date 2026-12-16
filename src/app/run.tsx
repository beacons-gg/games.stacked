import { ContributeAction } from '@/components/contribute-action';
import { OutOfRuns } from '@/components/challenge-runs';
import { StackRunAction } from '@/components/stack-run-action';
import { RaidRunAction } from '@/components/raid-run-action';
import { HandGuide } from '@/components/hand-guide';
import { DeckGrid } from '@/components/deck-grid';
import { RunInfoButton, RunInfoSheet } from '@/components/run-info';
import { HandCard } from '@/components/hand-card';
import { CardBack } from '@/components/pack';
import { frameOfCard, loadCopiesEver } from '@/storage/collection';
import { RunResults, UpgradeOffer } from '@/components/overlays';
import { PlayingCardView } from '@/components/playing-card';
import { ObjectiveToast } from '@/components/objective-toast';
import { ScoreTable } from '@/components/score-table';
import { Button, Panel, Pips } from '@/components/ui';
import { SpecialCardRow } from '@/components/upgrade-card';
import { sortCards, totalRounds } from '@/game';
import { useGame } from '@/hooks/use-game';
import { scoringView } from '@/hooks/use-scoring';
import { getChallenge } from '@/world';
import { colors, formatScore } from '@/theme';
import { CountUp } from '@/components/effects';
import { SoundToggle } from '@/components/sound-toggle';
import { goBack, goHome } from '@/utils/navigation';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

const MAX_COL = 560;
/** Stagger between cards dealt together. */
const DEAL_STAGGER_MS = 70;
const WIDE = 960;
const SIDE_W = 340;

function ProgressBar({ value, target }: { value: number; target: number }) {
  const pct = Math.min(1, target > 0 ? value / target : 0);
  const fill = useSharedValue(0);
  useEffect(() => {
    fill.value = withTiming(pct, { duration: 450 });
  }, [pct, fill]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }));
  return (
    <View style={styles.bar}>
      <Animated.View style={[styles.barFill, { backgroundColor: pct >= 1 ? colors.win : colors.gold }, style]} />
    </View>
  );
}

export default function RunScreen() {
  const params = useLocalSearchParams<{ mode?: string; challenge?: string; stack?: string; raid?: string }>();
  const challenge = params.challenge ? getChallenge(params.challenge) : undefined;
  // A stack's pickup run: two rounds to win a card from the stack.
  const stackId = params.stack ?? null;
  // A raid run: one round, every hand counts, and the score goes to the raid (doc/raids.md).
  const raidId = params.raid ?? null;
  const game = useGame(
    params.mode === 'new' ? 'new' : 'continue',
    challenge?.id ?? (stackId ? `stack:${stackId}` : raidId ? `raid:${raidId}` : undefined),
  );
  const { width } = useWindowDimensions();
  const [sortBy, setSortBy] = useState<'rank' | 'suit'>('rank');
  // The Details sheet: deck left, hand values, the selection's score breakdown.
  const [showDetails, setShowDetails] = useState(false);
  // Milestone frames on the variants the player has collected (cosmetic only).
  const [copiesEver, setCopiesEver] = useState<Record<string, number>>({});
  // The deck pile's center on screen: new cards fly from there into the hand.
  const pileRef = useRef<View>(null);
  const deckPoint = useRef<{ x: number; y: number } | null>(null);
  const measurePile = () =>
    pileRef.current?.measureInWindow((x, y, w, h) => {
      if (w) deckPoint.current = { x: x + Math.min(w, 22) / 2, y: y + h / 2 };
    });
  // Cards dealt in the same moment fly one after another.
  const dealtAt = useRef<{ at: number; count: number }>({ at: 0, count: 0 });
  const dealDelay = () => {
    const now = Date.now();
    if (now - dealtAt.current.at > 250) dealtAt.current = { at: now, count: 0 };
    return dealtAt.current.count++ * DEAL_STAGGER_MS;
  };
  useEffect(() => {
    loadCopiesEver().then(setCopiesEver);
  }, []);
  const { run, data, scoring, selected } = game;

  // Asked for a challenge run with none left today (even from a finished run's results).
  if (game.outOfRuns && challenge) return <OutOfRuns def={challenge} />;
  if (!run) return <View style={styles.safe} />;

  const wide = width >= WIDE;
  const col = Math.min(width, MAX_COL) - 32;
  const n = data.rules.handSize;
  const gap = 5;
  const cardWidth = Math.min(78, Math.floor((col - gap * (n - 1)) / n));
  const tableCardWidth = Math.min(64, Math.floor((col - 4 * 6) / 5));
  const slot = Math.min(60, Math.floor((col - 4 * 8) / data.rules.maxUpgrades));

  // While a hand is scoring, the played cards are on the table, not in the hand.
  const shown = scoringView(scoring);
  const hand = sortCards(run.hand.filter((c) => !shown.played.has(c.id)), sortBy);
  const shownScore = scoring && shown.done ? scoring.next.roundScore : run.roundScore;
  // Confetti when this hand clears the round, or is big for the target.
  const celebrate = !!scoring && (scoring.next.roundScore >= run.targetScore || scoring.result.score >= run.targetScore * 0.4);

  const canAct = run.phase === 'playing' && !game.busy;
  // A raid run: no target, every hand counts.
  const scoreAttack = !!run.challenge?.scoreAttack;
  const playLabel = game.playCost > 1 ? `PLAY HAND (−${game.playCost})` : 'PLAY HAND';

  const board = (
    <View style={[styles.col, { width: Math.min(width, MAX_COL) }]}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel="Back to home. Your run is saved."
          hitSlop={10}
        >
          <Text style={styles.close}>✕</Text>
        </Pressable>
        <View style={styles.roundWrap}>
          {challenge || stackId || raidId ? (
            <Text style={styles.challengeTag} numberOfLines={1}>
              {challenge ? challenge.title.toUpperCase() : stackId ? 'WIN A CARD FROM THE STACK' : 'RAID · BREAK THE HOUSE'}
            </Text>
          ) : null}
          <Text style={styles.round}>
            ROUND <Text style={{ color: colors.text }}>{run.round}</Text>
            <Text style={{ color: colors.textMute }}>/{totalRounds(data, run)}</Text>
          </Text>
        </View>
        <SoundToggle />
      </View>

      {/* Score vs target */}
      <Panel style={styles.scoreCard}>
        <View style={styles.scoreRow}>
          <View>
            <Text style={styles.label}>SCORE</Text>
            <CountUp value={shownScore} format={formatScore} style={styles.score} duration={600} />
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.label}>{scoreAttack ? 'RAID RUN' : 'TARGET'}</Text>
            {scoreAttack ? <Text style={styles.raidNote}>Every hand counts</Text> : <Text style={styles.target}>{formatScore(run.targetScore)}</Text>}
          </View>
        </View>
        {scoreAttack ? null : <ProgressBar value={shownScore} target={run.targetScore} />}
        <View style={styles.counters}>
          <View style={styles.counter}>
            <Text style={styles.counterLabel}>PLAYS</Text>
            <Pips total={data.rules.playsPerRound} left={run.playsRemaining} color={colors.chips} />
          </View>
          <View style={styles.counter}>
            <Text style={styles.counterLabel}>DISCARDS</Text>
            <Pips total={data.rules.discardsPerRound} left={run.discardsRemaining} color={colors.mult} />
          </View>
          {/* The draw pile: the next card's own back on top (an Art Deco back shows it's one of yours). */}
          {/* Tapping it shows what's left in the deck. */}
          <Pressable
            onPress={() => setShowDetails(true)}
            accessibilityRole="button"
            accessibilityLabel={`${run.drawPile.length} cards left in the deck. Show details`}
            style={styles.pileWrap}
            hitSlop={8}
          >
            <View ref={pileRef} onLayout={measurePile} collapsable={false} style={styles.pile}>
              {run.drawPile.length ? <CardBack width={22} design={run.cardBacks?.[run.drawPile[0].id]} /> : null}
              <Text style={styles.deck}>{run.drawPile.length}</Text>
            </View>
          </Pressable>
        </View>
      </Panel>

      {/* Special cards */}
      <View style={styles.upgrades}>
        <SpecialCardRow
          data={data}
          upgrades={run.upgrades}
          scoring={scoring}
          size={slot}
          idle={run.upgrades.length === 0 ? <Text style={styles.upgradeHint}>Clear a round to earn a bonus card</Text> : null}
        />
      </View>

      {/* Table */}
      <ScoreTable
        celebrate={celebrate}
        data={data}
        preview={game.preview}
        scoring={scoring}
        cardWidth={tableCardWidth}
        onSkip={game.skipAnimation}
        hint={run.round === 1 && run.stats.handsPlayed === 0 ? 'Tap cards to build a poker hand,\nthen play it.' : 'Select up to 5 cards'}
      />

      {/* Hand */}
      <View style={[styles.hand, { gap, paddingTop: Math.round(cardWidth * 0.35) }]}>
        {hand.map((card, i) => {
          const order = selected.indexOf(card.id);
          // Where this card sits in the centered row: when it changes, the card glides there.
          const slotX = (col - (hand.length * cardWidth + (hand.length - 1) * gap)) / 2 + i * (cardWidth + gap);
          return (
            <HandCard
              key={card.id}
              width={cardWidth}
              slotX={slotX}
              deck={deckPoint}
              delayFor={dealDelay}
              back={run.cardBacks?.[card.id]}
              leaving={game.tossing.includes(card.id)}
            >
              <PlayingCardView
                card={card}
                width={cardWidth}
                selected={order >= 0}
                order={order >= 0 && selected.length > 1 ? order + 1 : undefined}
                disabled={!canAct}
                onPress={() => game.toggle(card.id)}
                frame={frameOfCard(copiesEver, card)}
              />
            </HandCard>
          );
        })}
      </View>

      {/* Actions */}
      <View style={styles.actions}>
        <Button
          label="DISCARD"
          sublabel={`${run.discardsRemaining} left`}
          variant="danger"
          style={{ flex: 1 }}
          disabled={!canAct || selected.length === 0 || run.discardsRemaining === 0}
          onPress={game.discard}
        />
        <Button
          label={playLabel}
          sublabel={selected.length ? `${selected.length} card${selected.length > 1 ? 's' : ''}` : 'select cards'}
          style={{ flex: 1.6 }}
          disabled={!canAct || selected.length === 0}
          onPress={game.play}
        />
      </View>
      <View style={styles.subActions}>
        <Pressable onPress={() => setSortBy(sortBy === 'rank' ? 'suit' : 'rank')} hitSlop={8} accessibilityRole="button">
          <Text style={styles.link}>Sort by {sortBy === 'rank' ? 'suit' : 'rank'}</Text>
        </Pressable>
        {selected.length ? (
          <Pressable onPress={game.clearSelection} hitSlop={8} accessibilityRole="button">
            <Text style={styles.link}>Clear selection</Text>
          </Pressable>
        ) : null}
        <RunInfoButton onPress={() => setShowDetails(true)} />
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.layout}>
        {board}
        {wide ? (
          <ScrollView style={styles.side} contentContainerStyle={{ padding: 16, gap: 24 }}>
            <HandGuide
              data={data}
              upgrades={run.upgrades}
              highlight={scoring?.result.handType ?? game.preview?.handType}
              counts={run.stats.handTypeCounts}
            />
            <View>
              <Text style={styles.sideHeading}>DECK</Text>
              <DeckGrid run={run} width={SIDE_W - 32} />
            </View>
          </ScrollView>
        ) : null}
      </View>

      {showDetails ? (
        <RunInfoSheet
          data={data}
          run={run}
          selected={selected}
          onClose={() => setShowDetails(false)}
          width={col}
        />
      ) : null}

      {run.phase === 'choosing_upgrade' ? <UpgradeOffer data={data} run={run} fresh={game.freshOffer} onPick={game.pickUpgrade} /> : null}
      {run.phase === 'won' || run.phase === 'lost' ? (
        <RunResults
          data={data}
          run={run}
          end={game.runEnd}
          onAgain={game.restart}
          onHome={goHome}
          challenge={
            challenge ? (
              <ContributeAction def={challenge} run={run} onAgain={game.restart} />
            ) : stackId ? (
              <StackRunAction stackId={stackId} won={run.phase === 'won'} onAgain={game.restart} />
            ) : raidId ? (
              <RaidRunAction raidId={raidId} run={run} onAgain={game.restart} />
            ) : undefined
          }
        />
      ) : null}
      {/* Last, so it shows above the result overlays too. */}
      <ObjectiveToast def={game.objectiveDone[0]} onDone={game.dismissObjective} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  layout: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  col: { flex: 1, maxWidth: MAX_COL, paddingHorizontal: 16, paddingBottom: 10 },
  side: { maxWidth: SIDE_W, borderLeftWidth: 1, borderLeftColor: colors.line, flexGrow: 0, flexBasis: SIDE_W },
  sideHeading: { color: colors.textMute, fontSize: 11, fontWeight: '900', letterSpacing: 1.5, marginBottom: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  roundWrap: { flex: 1, alignItems: 'center' },
  challengeTag: { color: colors.accent, fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  close: { color: colors.textDim, fontSize: 20, fontWeight: '900', width: 20, textAlign: 'center' },
  round: { color: colors.textDim, fontSize: 15, fontWeight: '900', letterSpacing: 2 },
  scoreCard: { gap: 8 },
  scoreRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  label: { color: colors.textMute, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  score: { color: colors.text, fontSize: 34, fontWeight: '900', fontVariant: ['tabular-nums'], lineHeight: 38 },
  target: { color: colors.gold, fontSize: 24, fontWeight: '900', fontVariant: ['tabular-nums'] },
  raidNote: { color: colors.gold, fontSize: 15, fontWeight: '800', marginTop: 8 },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.bgDeep, overflow: 'hidden' },
  barFill: { height: '100%', width: '100%', borderRadius: 4, transformOrigin: 'left' },
  counters: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  counter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  counterLabel: { color: colors.textMute, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  pileWrap: { marginLeft: 'auto' },
  pile: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  deck: { color: colors.textMute, fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  upgrades: { marginTop: 12 },
  upgradeHint: { color: colors.textMute, fontSize: 12, textAlign: 'center' },
  hand: { flexDirection: 'row', justifyContent: 'center', marginBottom: 12 },
  actions: { flexDirection: 'row', gap: 10 },
  subActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 20, rowGap: 8, paddingTop: 10 },
  link: { color: colors.textDim, fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' },
});
