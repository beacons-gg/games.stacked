/**
 * The daily pack: a sealed pack, opened with a tap, three cards turned over
 * one at a time. The cards are added to the collection the moment the pack
 * opens (leaving mid-reveal loses nothing). Opened already: today's three
 * cards, face up, and when the next pack arrives.
 */
import { playSound } from '@/audio/sfx';
import { entryKey, groupCollection } from '@/collection/deck';
import { backName, DEFAULT_BACK } from '@/cosmetics/catalog';
import { DAILY_PACK, type PackCard } from '@/collection/packs';
import { loadAllCards } from '@/storage/collection';
import { FlipCard, RevealBurst, revealFeedback, SealedPack } from '@/components/pack';
import { Screen } from '@/components/layout';
import { NotificationsPrompt } from '@/components/notifications';
import { syncReminders } from '@/notifications';
import { Button } from '@/components/ui';
import { cardLabel, DEFAULT_GAME_DATA as data, getVariant } from '@/game';
import { openTodaysPack, todaysPack, type DailyPack } from '@/storage/daily';
import { colors, rarityColors, textGlyphs, titleStyle } from '@/theme';
import { haptic } from '@/utils/haptics';
import { openCard } from '@/utils/navigation';
import { formatDuration } from '@/world';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomOut } from 'react-native-reanimated';

type Stage = 'loading' | 'sealed' | 'revealing' | 'done';

export default function PackScreen() {
  const { width } = useWindowDimensions();
  const [pack, setPack] = useState<DailyPack | null>(null);
  const [stage, setStage] = useState<Stage>('loading');
  const [shown, setShown] = useState<boolean[]>([]);
  const [now, setNow] = useState(() => Date.now());
  // Copies of each card held before this pack, so each reveal can say NEW or "You have 3".
  const [before, setBefore] = useState<Record<string, number>>({});

  useEffect(() => {
    Promise.all([todaysPack(), loadAllCards()]).then(([p, owned]) => {
      const counts: Record<string, number> = {};
      for (const e of groupCollection(data, owned)) counts[entryKey(e.card, e.variant, e.back)] = e.copies;
      // An opened pack is already in the collection: count it out again.
      for (const c of p.claimed ? p.cards : []) {
        const k = entryKey(c.card, c.variant, c.back);
        counts[k] = Math.max(0, (counts[k] ?? 0) - 1);
      }
      setBefore(counts);
      setPack(p);
      setShown(p.cards.map(() => p.claimed));
      setStage(p.claimed ? 'done' : 'sealed');
    });
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const open = async () => {
    haptic.play();
    playSound('play');
    setStage('revealing');
    setPack(await openTodaysPack());
    syncReminders().catch(() => {});
  };

  // The latest reveal state, for 'turn them all over' (timers outlive a render).
  const shownRef = useRef<boolean[]>([]);
  useEffect(() => {
    shownRef.current = shown;
  }, [shown]);

  const reveal = (i: number) => {
    if (!pack || shownRef.current[i]) return;
    revealFeedback(pack.cards[i].rarity);
    const next = shownRef.current.map((s, j) => s || j === i);
    shownRef.current = next;
    setShown(next);
    if (next.every(Boolean)) setTimeout(() => setStage('done'), 700);
  };

  /** How many of this card you have once it's added (earlier copies in the same pack count too). */
  const haveAfter = (i: number) => {
    const key = (c: PackCard) => entryKey(c.card, c.variant, c.back);
    const k = key(pack!.cards[i]);
    return (before[k] ?? 0) + pack!.cards.slice(0, i + 1).filter((c) => key(c) === k).length;
  };
  const spares = pack ? pack.cards.filter((_, i) => haveAfter(i) > 1).length : 0;

  const cardW = Math.min(104, Math.floor((Math.min(width, 560) - 32 - 2 * 14) / 3));
  const nextIn = (pack?.readyAt ?? 0) - now;

  return (
    <Screen
      kicker="TODAY"
      title={DAILY_PACK.name}
      intro="Three free card variants for your Arcade deck. A new pack is ready 23 hours after you open one, so you pick your pack time."
    >

          {stage === 'sealed' ? (
            <Animated.View exiting={ZoomOut.duration(220)} style={styles.center}>
              <Pressable onPress={open} accessibilityRole="button" accessibilityLabel="Open today's pack">
                <SealedPack width={Math.min(240, width - 64)} title={DAILY_PACK.name} subtitle={`${DAILY_PACK.cards} CARDS · ${pack?.period ?? ''}`} />
              </Pressable>
              <Button label="OPEN PACK" size="lg" onPress={open} style={{ alignSelf: 'stretch' }} />
            </Animated.View>
          ) : null}

          {(stage === 'revealing' || stage === 'done') && pack ? (
            <Animated.View entering={FadeIn.duration(250)} style={styles.center}>
              <View style={styles.row}>
                {pack.cards.map((c, i) => {
                  const v = getVariant(data, c.variant);
                  const r = rarityColors[c.rarity];
                  return (
                    <View key={c.card} style={styles.slot}>
                      <FlipCard
                        back={c.back}
                        card={c.playing}
                        rarity={c.rarity}
                        width={cardW}
                        revealed={shown[i]}
                        onPress={stage === 'revealing' && !shown[i] ? () => reveal(i) : shown[i] ? () => openCard(c.card, c.variant, c.back) : undefined}
                      />
                      {shown[i] ? <RevealBurst rarity={c.rarity} top={60} /> : null}
                      {shown[i] ? (
                        <Animated.View entering={FadeIn.duration(200)} style={styles.caption}>
                          <Text style={[styles.rarity, { color: r.edge }]}>{r.label.toUpperCase()}</Text>
                          <Text style={styles.cardName} numberOfLines={1}>
                            {v.name} {textGlyphs(cardLabel(c.playing))}
                          </Text>
                          <Text style={styles.effect} numberOfLines={3}>
                            {v.description}
                          </Text>
                          {c.back !== DEFAULT_BACK ? <Text style={styles.backTag}>{backName(c.back).toUpperCase()} BACK</Text> : null}
                          {haveAfter(i) === 1 ? <Text style={styles.newTag}>NEW</Text> : <Text style={styles.have}>You have {haveAfter(i)}</Text>}
                        </Animated.View>
                      ) : (
                        <Text style={styles.tapHint}>tap to turn</Text>
                      )}
                    </View>
                  );
                })}
              </View>

              {stage === 'revealing' ? (
                <Animated.View exiting={FadeOut.duration(150)} style={{ alignSelf: 'stretch' }}>
                  <Button label="Turn them all over" variant="ghost" onPress={() => pack.cards.forEach((_, i) => setTimeout(() => reveal(i), i * 450))} />
                </Animated.View>
              ) : (
                <Animated.View entering={FadeIn.duration(250)} style={styles.after}>
                  <Text style={styles.added}>Added to your collection. Tap a card to see what it’s good for.</Text>
                  {spares ? (
                    <Pressable onPress={() => router.push('/drop')} accessibilityRole="button" hitSlop={8}>
                      <Text style={styles.spares}>
                        {spares === 1 ? 'One is a spare' : `${spares} are spares`}: drop {spares === 1 ? 'it' : 'them'} in a stack for a player near you ›
                      </Text>
                    </Pressable>
                  ) : null}
                  <Button label="Put them in your deck" onPress={() => router.replace('/collection')} style={{ alignSelf: 'stretch' }} />
                  <Text style={styles.next}>
                    Next pack in {formatDuration(nextIn)}, at {new Date(pack.readyAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.
                  </Text>
                  <NotificationsPrompt />
                </Animated.View>
              )}
            </Animated.View>
          ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: 18, marginTop: 8 },
  row: { flexDirection: 'row', gap: 14, justifyContent: 'center' },
  slot: { alignItems: 'center', gap: 8 },
  caption: { alignItems: 'center', gap: 2, maxWidth: 110 },
  backTag: { color: colors.gold, fontSize: 9, fontWeight: '900', letterSpacing: 1.2, marginTop: 2 },
  newTag: { color: colors.gold, fontSize: 10, fontWeight: '900', letterSpacing: 1.2, marginTop: 2 },
  have: { color: colors.textMute, fontSize: 11, fontWeight: '700', marginTop: 2 },
  spares: { color: colors.gold, fontSize: 13, fontWeight: '700', textAlign: 'center', lineHeight: 19 },
  rarity: { fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  cardName: { color: colors.text, fontSize: 15, ...titleStyle() },
  effect: { color: colors.textDim, fontSize: 11, textAlign: 'center', lineHeight: 15 },
  tapHint: { color: colors.textMute, fontSize: 11 },
  after: { alignItems: 'center', gap: 10, alignSelf: 'stretch' },
  added: { color: colors.win, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  next: { color: colors.textMute, fontSize: 12 },
});
