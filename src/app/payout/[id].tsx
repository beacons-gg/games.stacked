/**
 * The payout: what happens when a community challenge reaches a goal. The
 * total rolls up to the goal on a marquee, a stamp thumps down, chips rain,
 * then the goal's card is dealt face-down for the player to claim and turn
 * over, with what it does. A player without a run yet sees the card locked
 * and is invited to play. Opens by itself once per goal (from the challenge
 * screen), and from CLAIM YOUR CARD on Play and the challenge screen.
 */
import { playSound, type Sound } from '@/audio/sfx';
import { collectReward, SessionExpiredError } from '@/beacon/challenges';
import { CardSeal } from '@/components/card-seal';
import { backToChallenge, runsLeftWords, useRunsLeft } from '@/components/challenge-runs';
import { DiamondKicker } from '@/components/deco';
import { DecoIcon } from '@/components/deco-icons';
import { Burst, CountUp } from '@/components/effects';
import { useJoinWorld } from '@/components/join-world';
import { IconButton, Screen, text } from '@/components/layout';
import { FLIP_MS, FlipCard, revealFeedback } from '@/components/pack';
import { ChipRain, Glow, MarqueeFrame, Rays, Stamp } from '@/components/payout-scene';
import { tierCardName } from '@/components/phase-banner';
import { Button, ProgressBar } from '@/components/ui';
import type { Seal } from '@/collection/seals';
import { cardFromId, cardId, cardLabel, DEFAULT_GAME_DATA, getVariant, rankLabel, suitSymbol } from '@/game';
import { useBeacon } from '@/hooks/use-beacon';
import { useChallenge } from '@/hooks/use-challenge';
import { usePlayerDid } from '@/hooks/use-player-did';
import { loadGivenSeals, type OwnedCard } from '@/storage/collection';
import { loadRun } from '@/storage/saves';
import { colors, formatScore, palette, textGlyphs, titleStyle } from '@/theme';
import { haptic } from '@/utils/haptics';
import { openCard } from '@/utils/navigation';
import { markPayoutsSeen } from '@/storage/payouts';
import {
  getChallenge,
  impactShare,
  payoutKeys,
  payoutLeft,
  playerPayout,
  rewardExample,
  uniqueContents,
  type ChallengeDefinition,
  type Payout,
  type TierProgress,
} from '@/world';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

const data = DEFAULT_GAME_DATA;

/** The show, in steps: bulbs on, the total rolls, the stamp, the card dealt, then the hint to tap it. */
const LIT = 1;
const ROLLING = 2;
const STAMPED = 3;
const DEALT = 4;
const READY = 5;
const ROLL_AT = 400;
const ROLL_MS = 1500;
const STAMP_AT = 1900;
const DEAL_AT = 2400;
const READY_AT = 2900;
/** How long the turned card holds the stage before what it does comes up. */
const AFTER_MS = 1100;

const sameCard = (c: OwnedCard, t: TierProgress) => c.rank === t.tier.card.rank && c.suit === t.tier.card.suit && c.variant === t.tier.card.variant;

export default function PayoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const def = getChallenge(id);
  const beacon = useBeacon();
  const joinWorld = useJoinWorld();
  const did = usePlayerDid();
  const live = useChallenge(def, did ?? null);
  const runs = useRunsLeft(def, live.roomState, did);
  const still = useReducedMotion();
  // Covered by a card's details: the sunburst stops turning.
  const focused = useIsFocused();
  const { width, height } = useWindowDimensions();

  // What the goals hold for this player, and the total, as the screen opened (once that can be told):
  // claiming changes the room, not the show.
  const [opened, setOpened] = useState<{ payout: Payout | null; total: number } | undefined>(undefined);
  if (opened === undefined) {
    const p = playerPayout(live.progress, did);
    if (p !== undefined) setOpened({ payout: p, total: live.progress?.total ?? 0 });
  }
  const payout = opened?.payout;
  // Shown, however it was opened: it won't open by itself again.
  useEffect(() => {
    if (def && payout && payout.kind !== 'gone') markPayoutsSeen(payoutKeys(def, payout));
  }, [def, payout]);

  const [stage, setStage] = useState(0);
  // Skipped: everything jumps to where it ends.
  const [fast, setFast] = useState(false);
  const instant = still || fast;
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [claimed, setClaimed] = useState<OwnedCard[] | null>(null);
  const [seals, setSeals] = useState<Record<string, Seal | null>>({});
  const [turned, setTurned] = useState<string[]>([]);
  const [claiming, setClaiming] = useState(false);
  // Set before the first await: a quick second tap must not claim again.
  const claimingNow = useRef(false);
  const [message, setMessage] = useState<string | null>(null);
  const [after, setAfter] = useState(false);
  const [hasSavedRun, setHasSavedRun] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (def) loadRun(`challenge:${def.id}`).then((r) => setHasSavedRun(!!r));
    }, [def]),
  );

  // The show starts once the payout is known; with Reduce Motion, it's simply there.
  useEffect(() => {
    if (!payout) return;
    const at = (ms: number, fn: () => void) => setTimeout(fn, ms);
    const tick = (k: number) => () => {
      playSound(`chip-${k}` as Sound);
      haptic.tick();
    };
    timers.current = still
      ? [at(0, () => setStage(READY))]
      : [
          at(150, () => setStage(LIT)),
          at(ROLL_AT, () => setStage(ROLLING)),
          ...[0, 1, 2, 3, 4, 5].map((k) => at(ROLL_AT + k * 250, tick(k))),
          at(STAMP_AT, () => {
            setStage(STAMPED);
            haptic.big();
            playSound('clear');
          }),
          at(DEAL_AT, () => {
            setStage(DEALT);
            playSound('select');
          }),
          at(READY_AT, () => setStage(READY)),
        ];
    return () => timers.current.forEach(clearTimeout);
  }, [payout, still]);

  /** A tap before the card is ready: straight to the card. */
  const skip = () => {
    if (stage >= READY) return;
    timers.current.forEach(clearTimeout);
    if (stage < STAMPED) haptic.big();
    setFast(true);
    setStage(READY);
  };

  const close = () => (router.canGoBack() ? router.back() : def && backToChallenge(def.id));

  if (!def) {
    return (
      <Screen kicker="COMMUNITY CHALLENGE" title="Unknown challenge">
        <Text style={text.body}>This challenge isn’t in this version of STACKED.</Text>
      </Screen>
    );
  }
  if (payout === null || (payout === undefined && (live.state === 'offline' || live.state === 'missing'))) {
    return (
      <Screen kicker={def.title.toUpperCase()} title="Nothing to claim">
        <Text style={text.body}>
          {payout === null ? 'There’s no card to claim here right now.' : 'Can’t reach the shared world right now. Try again in a moment.'}
        </Text>
        <Button label="BACK TO THE CHALLENGE" onPress={() => backToChallenge(def.id)} />
      </Screen>
    );
  }

  const progress = live.progress;
  const tiers = payout?.tiers ?? [];
  const share = impactShare(progress);
  const runsInRoom = uniqueContents(live.roomState).length;
  const cardWidth = tiers.length > 1 ? 112 : 128;

  // The claimed card of each goal, and the goals that gave one.
  const cardOf = (t: TierProgress) => claimed?.find((c) => sameCard(c, t));
  const winnable = tiers.filter(cardOf);

  const claimAndTurn = async (tier: TierProgress) => {
    if (payout?.kind !== 'claim' || claimingNow.current) return;
    let cards = claimed;
    if (!cards) {
      claimingNow.current = true;
      try {
        const wallet = await joinWorld('then claim your card');
        if (!wallet) return;
        setClaiming(true);
        setMessage(null);
        cards = await collectReward(def, wallet);
        setClaimed(cards);
        if (!cards.length) setMessage('Nothing new to claim: the card is yours already, or the last one just went.');
        loadGivenSeals(cards).then((s) => setSeals(Object.fromEntries(cards!.map((c, i) => [c.unique, s[i] ?? null]))));
      } catch (err) {
        if (err instanceof SessionExpiredError) beacon.sessionExpired();
        haptic.fail();
        setMessage(err instanceof Error ? err.message : String(err));
        return;
      } finally {
        claimingNow.current = false;
        setClaiming(false);
        live.refresh();
      }
    }
    const card = cards.find((c) => sameCard(c, tier));
    if (!card) return;
    if (turned.includes(tier.tier.pool)) return openCard(cardId(card.rank, card.suit), card.variant, card.back);
    revealFeedback(getVariant(data, card.variant).rarity);
    haptic.success();
    const now = [...turned, tier.tier.pool];
    setTurned(now);
    // Every card won is face up: what they do comes up.
    if (now.length === tiers.filter((t) => cards!.some((c) => sameCard(c, t))).length) timers.current.push(setTimeout(() => setAfter(true), AFTER_MS));
  };

  const won = tiers.filter((t) => turned.includes(t.tier.pool));
  const shown = won[won.length - 1];
  const shownCard = shown && cardOf(shown);
  const nextTier = progress?.tiers.find((t) => !t.reached);

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#22382B', colors.bg, colors.bgDeep]} locations={[0, 0.6, 1]} style={StyleSheet.absoluteFill} />
      <Rays width={width} height={height} x={width / 2} y={height * 0.45} still={still || !focused} />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.column}>
          <View style={styles.topRow}>
            <IconButton label="Close" onPress={close}>
              <Text style={styles.close}>✕</Text>
            </IconButton>
          </View>

          {after ? (
            <DiamondKicker>{`${def.title.toUpperCase()} · GOAL REACHED`}</DiamondKicker>
          ) : (
            <>
              <MarqueeFrame on={stage >= LIT} still={still}>
                <Stamp label={tiers.length > 1 ? 'BOTH GOALS' : 'GOAL REACHED'} down={stage >= STAMPED} still={instant} />
                <DiamondKicker>{def.title.toUpperCase()}</DiamondKicker>
                <Text style={styles.headline} accessibilityRole="header">
                  The house pays out
                </Text>
                <CountUp value={stage >= ROLLING ? (opened?.total ?? 0) : 0} duration={instant ? 1 : ROLL_MS} format={formatScore} style={styles.odometer} />
                <Text style={styles.odoLabel}>THE COMMUNITY’S TOTAL</Text>
                <FillBar full={stage >= ROLLING} fast={instant} />
              </MarqueeFrame>
              <Fade on={stage >= STAMPED}>
                <Text style={styles.stats}>
                  <Text style={styles.statNum}>{progress?.contributors ?? 0}</Text> {progress?.contributors === 1 ? 'player' : 'players'}
                  {'  ◆  '}
                  <Text style={styles.statNum}>{runsInRoom}</Text> {runsInRoom === 1 ? 'run' : 'runs'}
                  {progress?.me?.runs ? (
                    <>
                      {'  ◆  '}you added <Text style={styles.statNum}>{Math.max(1, Math.round(share * 100))}%</Text>
                    </>
                  ) : null}
                </Text>
              </Fade>
            </>
          )}

          <View style={after ? styles.dealAfter : styles.deal}>
            {stage >= DEALT && !after ? <Glow size={220} still={still || !focused} /> : null}
            <View style={styles.cards}>
              {tiers.map((t, i) => {
                const card = cardOf(t);
                return (
                  <DealtCard
                    key={t.tier.pool}
                    tier={t}
                    width={after ? 150 : cardWidth}
                    shown={stage >= DEALT}
                    turned={turned.includes(t.tier.pool)}
                    claiming={claiming}
                    cover={payout?.kind === 'join' ? 'locked' : payout?.kind === 'gone' || (claimed && !card) ? 'gone' : null}
                    seal={card ? (seals[card.unique] ?? null) : null}
                    tilt={tiers.length > 1 ? (i === 0 ? -8 : 8) : 0}
                    still={still}
                    onPress={() => claimAndTurn(t)}
                  />
                );
              })}
            </View>
            {!after ? (
              <Fade on={stage >= READY}>
                <Hint def={def} payout={payout} claiming={claiming} won={claimed ? winnable.length : null} turned={turned.length} still={still} />
              </Fade>
            ) : null}
          </View>

          {message ? <Text style={styles.message}>{message}</Text> : null}

          {after && shown && shownCard ? (
            <Fade on>
              <View style={styles.after}>
                <Text style={styles.yours}>
                  {won.map((t) => tierCardName(t.tier)).join(' and ')} {won.length > 1 ? 'are' : 'is'} yours
                </Text>
                <Facts def={def} tier={shown} />
                {nextTier && progress ? (
                  <View style={styles.next}>
                    <Text style={styles.nextText}>
                      NEXT · {formatScore(nextTier.tier.goal)} · {tierCardName(nextTier.tier)}
                    </Text>
                    <ProgressBar fraction={progress.total / nextTier.tier.goal} height={6} style={{ flex: 1 }} />
                  </View>
                ) : null}
                <Button label="SEE IT IN YOUR DECK" onPress={() => openCard(cardId(shownCard.rank, shownCard.suit), shownCard.variant, shownCard.back)} />
                <Button label="Back to the challenge" variant="secondary" onPress={() => backToChallenge(def.id)} />
              </View>
            </Fade>
          ) : null}

          {payout?.kind === 'join' && stage >= READY ? (
            <Button
              label={hasSavedRun ? 'CONTINUE' : runs?.left === 0 ? 'BACK TOMORROW' : 'PLAY CHALLENGE'}
              sublabel={hasSavedRun ? 'your challenge run' : runs ? runsLeftWords(runs) : undefined}
              pips={!hasSavedRun && runs ? runs : undefined}
              disabled={!hasSavedRun && runs?.left === 0}
              onPress={() => router.replace({ pathname: '/run', params: { mode: hasSavedRun ? 'continue' : 'new', challenge: def.id } })}
            />
          ) : null}
          {payout?.kind === 'gone' && stage >= READY ? <Button label="Back to the challenge" variant="secondary" onPress={() => backToChallenge(def.id)} /> : null}
          {/* During the show, a tap anywhere under the close button skips to the card. */}
          {payout && stage < READY ? <Pressable style={styles.skip} onPress={skip} accessibilityRole="button" accessibilityLabel="Skip to the card" /> : null}
        </View>
      </SafeAreaView>
      {stage >= STAMPED && !still ? <ChipRain width={width} height={height} /> : null}
    </View>
  );
}

/** What to do under the dealt card(s). */
function Hint({
  def,
  payout,
  claiming,
  won,
  turned,
  still,
}: {
  def: ChallengeDefinition;
  payout: Payout | undefined;
  claiming: boolean;
  /** Cards the claim gave; null before it. */
  won: number | null;
  turned: number;
  still: boolean;
}) {
  const first = payout?.tiers[0];
  if (!payout || !first) return null;
  const left = payoutLeft(payout);
  if (payout.kind === 'join') {
    const min = def.contribution.minScore;
    return (
      <View style={styles.hint}>
        <Text style={styles.invite}>
          Add one run{min ? ` of ${formatScore(min)} or more` : ''} to claim {payout.tiers.length > 1 ? 'these cards' : `a ${tierCardName(first.tier)}`}.
          {min ? '' : ' Any score counts.'}
        </Text>
        <Text style={text.small}>{left} · first come, first served</Text>
      </View>
    );
  }
  if (payout.kind === 'gone') {
    return (
      <View style={styles.hint}>
        <Text style={styles.invite}>All {first.tier.supply} were claimed. You can still play and add to the total.</Text>
      </View>
    );
  }
  // The claim came back empty: the message above says why, and there's nothing to tap.
  if (won === 0) return null;
  if (turned) return won && won > turned ? <Pulse still={still}>TAP THE NEXT CARD</Pulse> : null;
  return (
    <View style={styles.hint}>
      <Pulse still={still || claiming}>{claiming ? 'DEALING…' : won ? 'TAP TO TURN IT OVER' : 'TAP TO CLAIM YOUR CARD'}</Pulse>
      <Text style={text.small}>{left} · one per player</Text>
    </View>
  );
}

/** What the card just won does, in three lines. */
function Facts({ def, tier }: { def: ChallengeDefinition; tier: TierProgress }) {
  const { rank, suit, variant } = tier.tier.card;
  const example = rewardExample(rank, suit, variant);
  // `left` is from before this claim: this card is the next one.
  const number = Math.min(tier.tier.supply, tier.tier.supply - tier.left + 1);
  const facts: [string, string][] = [
    [textGlyphs(suitSymbol(suit)), `Replaces your plain ${textGlyphs(cardLabel({ rank, suit }))} in every Arcade run`],
    ['×', `${getVariant(data, variant).description.replace(/\.$/, '')}: a pair of ${rankLabel(rank)}s, ${formatScore(example.plain)} → ${formatScore(example.withReward)}`],
    ['#', `Card ${number} of ${tier.tier.supply} from ${def.title}`],
  ];
  return (
    <View style={styles.facts}>
      {facts.map(([icon, line]) => (
        <View key={icon} style={styles.fact}>
          <View style={styles.factIcon}>
            <Text style={styles.factGlyph}>{icon}</Text>
          </View>
          <Text style={styles.factText}>{line}</Text>
        </View>
      ))}
    </View>
  );
}

/** A dealt card: drops in, wobbles while the claim is on its way, turns over with sparks and its seal. */
function DealtCard({
  tier,
  width,
  shown,
  turned,
  claiming,
  cover,
  seal,
  tilt,
  still,
  onPress,
}: {
  tier: TierProgress;
  width: number;
  shown: boolean;
  turned: boolean;
  claiming: boolean;
  /** Over the card back: a lock (play to claim it) or ALL CLAIMED. */
  cover: 'locked' | 'gone' | null;
  seal: Seal | null;
  tilt: number;
  still: boolean;
  onPress: () => void;
}) {
  const drop = useSharedValue(0);
  const wobble = useSharedValue(0);
  useEffect(() => {
    if (shown) drop.value = still ? 1 : withSpring(1, { damping: 11, stiffness: 140 });
  }, [shown, still, drop]);
  useEffect(() => {
    if (claiming && !still) {
      wobble.value = withRepeat(withSequence(withTiming(-4, { duration: 75 }), withTiming(4, { duration: 150 }), withTiming(0, { duration: 75 })), -1, false);
    } else {
      cancelAnimation(wobble);
      wobble.value = withTiming(0, { duration: 80 });
    }
  }, [claiming, still, wobble]);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, drop.value * 1.5),
    transform: [{ translateY: (1 - drop.value) * -40 }, { rotate: `${tilt + wobble.value}deg` }],
  }));
  const { rank, suit, variant, back } = tier.tier.card;
  const face = cardFromId(cardId(rank, suit), variant)!;
  const rarity = getVariant(data, variant).rarity;
  return (
    <Animated.View style={[style, cover && { opacity: 0.75 }]}>
      <FlipCard card={face} rarity={rarity} width={width} revealed={turned} back={back} onPress={onPress} />
      {cover ? (
        <View pointerEvents="none" style={styles.cover}>
          {cover === 'locked' ? (
            <View style={styles.lock}>
              <DecoIcon name="key" size={22} color={palette.paleGold} />
            </View>
          ) : (
            <Text style={styles.coverText}>ALL CLAIMED</Text>
          )}
        </View>
      ) : null}
      {turned && seal ? <CardSeal seal={seal} spoken cardWidth={width} flat delay={FLIP_MS} /> : null}
      {turned && !still ? (
        <View pointerEvents="none" style={[styles.burst, { top: Math.round(width * 0.7) }]}>
          <Burst count={30} distance={150} />
        </View>
      ) : null}
    </Animated.View>
  );
}

/** Gold small caps that breathe, for what to tap. */
function Pulse({ children, still }: { children: string; still: boolean }) {
  const o = useSharedValue(1);
  useEffect(() => {
    if (still) {
      cancelAnimation(o);
      o.value = 1;
      return;
    }
    o.value = withRepeat(withSequence(withTiming(0.45, { duration: 700 }), withTiming(1, { duration: 700 })), -1, false);
    return () => cancelAnimation(o);
  }, [still, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.Text style={[styles.tap, style]}>{children}</Animated.Text>;
}

/** Fades its children in once `on`. */
function Fade({ on, children }: { on: boolean; children: React.ReactNode }) {
  const o = useSharedValue(0);
  useEffect(() => {
    if (on) o.value = withTiming(1, { duration: 350 });
  }, [on, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** The marquee's bar, filling with the roll. */
function FillBar({ full, fast }: { full: boolean; fast: boolean }) {
  const fill = useSharedValue(0);
  useEffect(() => {
    if (full) fill.value = fast ? 1 : withTiming(1, { duration: ROLL_MS, easing: Easing.out(Easing.cubic) });
  }, [full, fast, fill]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }));
  return (
    <View style={styles.bar}>
      <Animated.View style={[styles.barFill, style]} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, overflow: 'hidden' },
  safe: { flex: 1 },
  column: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 16, paddingBottom: 12, gap: 12 },
  skip: { position: 'absolute', left: 0, right: 0, bottom: 0, top: 64 },
  topRow: { flexDirection: 'row', justifyContent: 'flex-end', paddingTop: 8 },
  close: { color: colors.textDim, fontSize: 18, fontWeight: '900' },
  headline: { color: palette.paleGold, fontSize: 31, textAlign: 'center', marginTop: 6, ...titleStyle('black') },
  // The app's score numerals (heavy sans): Playfair's zeros read as Os at this size.
  odometer: { color: colors.gold, fontSize: 46, fontWeight: '900', marginTop: 6, fontVariant: ['tabular-nums'], textShadowColor: 'rgba(200,166,108,0.35)', textShadowRadius: 18 },
  odoLabel: { color: colors.textMute, fontSize: 11, fontWeight: '900', letterSpacing: 2, marginTop: 4 },
  bar: { alignSelf: 'stretch', height: 9, marginTop: 10, marginHorizontal: 6, borderRadius: 4, backgroundColor: colors.bgDeep, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  barFill: { height: '100%', width: '100%', backgroundColor: colors.gold, transformOrigin: 'left' },
  stats: { color: colors.textDim, fontSize: 12.5, fontWeight: '700', textAlign: 'center' },
  statNum: { color: colors.gold, fontWeight: '900' },
  deal: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  // Sized by the cards (web reads `flex: 0` as no height at all).
  dealAfter: { alignItems: 'center', paddingTop: 12 },
  cards: { flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center' },
  hint: { alignItems: 'center', gap: 6 },
  tap: { color: palette.paleGold, fontSize: 12, fontWeight: '900', letterSpacing: 2.4, textAlign: 'center' },
  invite: { color: colors.textDim, fontSize: 14, lineHeight: 21, textAlign: 'center', maxWidth: 290 },
  cover: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(12,11,13,0.7)', borderRadius: 6 },
  lock: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: palette.paleGold, backgroundColor: colors.bgDeep, alignItems: 'center', justifyContent: 'center' },
  coverText: { color: palette.paleGold, fontSize: 11, fontWeight: '900', letterSpacing: 1.6 },
  burst: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  message: { color: colors.gold, textAlign: 'center', fontWeight: '700' },
  after: { gap: 10 },
  yours: { color: palette.paleGold, fontSize: 25, textAlign: 'center', ...titleStyle('black') },
  facts: { gap: 7 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  factIcon: { width: 24, height: 24, borderWidth: 1, borderColor: colors.line, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  factGlyph: { color: colors.gold, fontSize: 12, fontWeight: '900' },
  factText: { flex: 1, color: colors.textDim, fontSize: 13, lineHeight: 18 },
  next: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nextText: { color: colors.textMute, fontSize: 12, fontWeight: '700' },
});
