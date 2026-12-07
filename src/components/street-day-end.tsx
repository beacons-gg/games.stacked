import { describeSeal } from '@/collection/seals';
import { backName, STREET_BACK } from '@/cosmetics/catalog';
import { cardLabel, DEFAULT_GAME_DATA as data, getVariant } from '@/game';
import { useSealFor } from '@/hooks/use-seal-for';
import { colors, formatScore, rarityColors, textGlyphs, titleStyle, variantStyles } from '@/theme';
import { variantCardName } from '@/utils/names';
import { openCard } from '@/utils/navigation';
import { formatDuration, nextDeal, streetDay, streetTier, type StreetReward, type StreetSession } from '@/world';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { CardSeal } from './card-seal';
import { cardWidthIn, CardWithBack } from './card-with-back';
import { Burst, CountUp } from './effects';
import { text } from './layout';
import { Overlay, Stat } from './overlays';
import { Button } from './ui';

/** Between the offered cards; and each one's padding and border, which the card's width leaves room for. */
const GAP = 6;
const CHOICE_PAD = 5;
const CHOICE_BORDER = 2;

/** "Wed, Dec 3" for a day key ("2026-12-03"), in the player's calendar. */
export function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/**
 * The end of a Street Deal day: the score, the tier it reached, and one card
 * of the best hand to keep, each shown as the variant it would be kept as.
 * Then the kept card, and when the next deal lands.
 */
export function StreetDayEnd({
  session,
  rewards,
  newBest,
  now,
  onKeep,
  onClose,
  onHome,
}: {
  session: StreetSession;
  rewards: StreetReward[];
  /** The card just kept made this the best day yet. */
  newBest?: boolean;
  now: number;
  onKeep: (cardId: string) => Promise<unknown>;
  /** Back to the streets (today), or on to today's deal (an earlier day). */
  onClose: () => void;
  onHome: () => void;
}) {
  const [pick, setPick] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The offer's row, measured: every card fits on one line, whatever the screen.
  const [rowWidth, setRowWidth] = useState(0);
  const run = session.run;
  const best = run.stats.bestHand;
  const { tier } = streetTier(run.totalScore);
  const today = session.day === streetDay(now);
  const chosen = rewards.find((r) => r.card.id === session.kept);
  const picked = rewards.find((r) => r.card.id === pick);
  const sealFor = useSealFor();
  const sealOf = (r: StreetReward) => sealFor({ ...r.card, back: STREET_BACK });
  const pickedSeal = picked && sealOf(picked);
  const n = Math.max(1, rewards.length);
  const cardWidth = Math.max(32, Math.min(72, cardWidthIn((rowWidth - (n - 1) * GAP) / n - 2 * (CHOICE_PAD + CHOICE_BORDER))));

  const keep = async () => {
    if (!pick) return;
    setSaving(true);
    setError(null);
    try {
      await onKeep(pick);
    } catch {
      setError('Couldn’t save the card on this phone. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Overlay>
      <Text style={styles.kicker}>{today ? 'TODAY’S STREET DEAL' : 'YOUR LAST STREET DEAL'} · {dayLabel(session.day).toUpperCase()}</Text>
      <Animated.View entering={FadeIn.duration(220)}>
        <CountUp value={run.totalScore} format={formatScore} style={styles.score} duration={900} />
      </Animated.View>
      <Text style={[styles.tier, { color: rarityColors[tier.rarity].edge }]}>★ {rarityColors[tier.rarity].label.toUpperCase()} REWARD ★</Text>
      <View style={styles.stats}>
        <Stat label="Hands" value={String(run.stats.handsPlayed)} />
        <Stat label="Blocks" value={String(session.taken.length)} />
        <Stat label="Best hand" value={best ? formatScore(best.score) : '–'} />
      </View>

      {chosen ? (
        <Animated.View entering={FadeIn.duration(200)} style={styles.kept}>
          <Text style={styles.kicker}>IN YOUR COLLECTION</Text>
          <View>
            <Animated.View entering={ZoomIn.duration(320)}>
              <CardWithBack card={chosen.card} width={110} back={STREET_BACK} onPress={() => openCard(chosen.card.id, chosen.card.variant, STREET_BACK)} />
            </Animated.View>
            <View style={styles.burst} pointerEvents="none">
              <Burst count={26} distance={170} />
            </View>
          </View>
          <Text style={styles.body}>
            {variantCardName(chosen.card.variant, chosen.card)} · {backName(STREET_BACK)} back
          </Text>
          {newBest ? <Text style={styles.best}>★ YOUR BEST DAY YET ★</Text> : null}
          {today ? <Text style={styles.body}>A new deal lands on the streets at midnight, in {formatDuration(nextDeal(now) - now)}.</Text> : null}
          <Button label={today ? 'Back to the streets' : 'TODAY’S DEAL'} size={today ? 'md' : 'lg'} variant={today ? 'secondary' : 'primary'} onPress={onClose} style={styles.wide} />
          <Button label="Home" variant="ghost" onPress={onHome} />
        </Animated.View>
      ) : (
        <>
          <Text style={styles.kicker}>KEEP ONE CARD</Text>
          <Text style={styles.body}>
            From your best hand{best ? `, ${data.hands[best.handType].name}` : ''}. It joins your collection with the Street back, found nowhere else.
          </Text>
          <View style={styles.offer} onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}>
            {rowWidth
              ? rewards.map((r, i) => {
                  const on = pick === r.card.id;
                  const seal = sealOf(r);
                  return (
                    <Animated.View key={r.card.id} entering={FadeInDown.delay(150 + i * 80).duration(240)}>
                      <Pressable
                        onPress={() => setPick(r.card.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={`${getVariant(data, r.card.variant).name} ${cardLabel(r.card)}, ${rarityColors[r.rarity].label}${seal ? `. ${describeSeal(seal)}` : ''}`}
                        style={[styles.choice, on && styles.choiceOn]}
                      >
                        <View>
                          <CardWithBack card={r.card} width={cardWidth} back={STREET_BACK} />
                          {seal ? <CardSeal seal={seal} cardWidth={cardWidth} delay={450 + i * 80} /> : null}
                        </View>
                        {/* The variant's tag is on the card; its rarity shows as a bar under it. */}
                        <View style={[styles.rarityBar, { backgroundColor: rarityColors[r.rarity].edge }]} />
                      </Pressable>
                    </Animated.View>
                  );
                })
              : null}
          </View>
          <Text style={styles.choiceDetail}>
            {picked ? (
              <>
                <Text style={{ color: variantStyles[picked.card.variant]?.edge ?? colors.text, fontWeight: '900' }}>{variantCardName(picked.card.variant, picked.card)}</Text>
                <Text style={{ color: rarityColors[picked.rarity].edge, fontWeight: '800' }}> · {rarityColors[picked.rarity].label}</Text>
                {`\n${textGlyphs(getVariant(data, picked.card.variant).description)}`}
                {pickedSeal ? <Text style={styles.sealNote}>{`\n${describeSeal(pickedSeal)}`}</Text> : null}
              </>
            ) : (
              'Tap a card to see what it does.'
            )}
          </Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button label={picked ? `KEEP ${textGlyphs(cardLabel(picked.card))}` : 'CHOOSE A CARD'} size="lg" disabled={!pick || saving} onPress={keep} style={styles.wide} />
          <Button label="Home" variant="ghost" onPress={onHome} />
        </>
      )}
    </Overlay>
  );
}

const styles = StyleSheet.create({
  kicker: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 2.5, textAlign: 'center', marginTop: 6 },
  score: { color: colors.gold, fontSize: 52, textAlign: 'center', fontVariant: ['tabular-nums'], ...titleStyle('black') },
  tier: { fontSize: 13, fontWeight: '900', letterSpacing: 2, textAlign: 'center' },
  stats: { flexDirection: 'row', gap: 8, marginTop: 4 },
  body: { ...text.body, textAlign: 'center' },
  best: { color: colors.gold, fontSize: 14, fontWeight: '900', letterSpacing: 2, textAlign: 'center' },
  offer: { flexDirection: 'row', justifyContent: 'center', gap: GAP, marginTop: 12, marginBottom: 6, minHeight: 60 },
  choice: { alignItems: 'center', gap: 3, padding: CHOICE_PAD, borderRadius: 6, borderWidth: CHOICE_BORDER, borderColor: 'transparent' },
  choiceOn: { borderColor: colors.goldEdge, backgroundColor: colors.panelHi, transform: [{ translateY: -4 }] },
  rarityBar: { height: 3, borderRadius: 2, alignSelf: 'stretch', marginHorizontal: 6 },
  choiceDetail: { color: colors.textDim, fontSize: 13, lineHeight: 19, textAlign: 'center', minHeight: 57 },
  sealNote: { color: colors.gold, fontWeight: '700' },
  kept: { alignItems: 'center', gap: 10, marginTop: 6 },
  burst: { position: 'absolute', left: 0, right: 0, top: '45%', alignItems: 'center' },
  wide: { alignSelf: 'stretch', marginTop: 6 },
  error: { color: colors.lose, fontSize: 13, textAlign: 'center' },
});
