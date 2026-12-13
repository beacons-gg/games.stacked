/**
 * The objectives board, styled as a casino challenge board: today's three
 * objectives (new ones at the player's local midnight) and permanent achievements. Finished
 * ones hand out a card variant (a device card) when claimed.
 */
import { playSound } from '@/audio/sfx';
import { getPack, nextDailyReset } from '@/collection/packs';
import { Burst } from '@/components/effects';
import { CardSeal } from '@/components/card-seal';
import { CardWithBack } from '@/components/card-with-back';
import { backName } from '@/cosmetics/catalog';
import { Screen, SectionLabel, text } from '@/components/layout';
import { Button, Panel } from '@/components/ui';
import { cardFromId, cardId, cardLabel, DEFAULT_GAME_DATA as data, getVariant, type Rarity } from '@/game';
import { target } from '@/progress/objectives';
import { loadAllCards, loadGivenSeals, type OwnedCard } from '@/storage/collection';
import { loadDeck } from '@/storage/deck';
import { activeDeck } from '@/collection/deck';
import type { Seal } from '@/collection/seals';
import { claimReward, loadBoard, type Board, type BoardEntry } from '@/storage/progress';
import { colors, radius, rarityColors, textGlyphs, titleStyle } from '@/theme';
import { haptic } from '@/utils/haptics';
import { openCard, openTab, useOpenOnce } from '@/utils/navigation';
import { formatDuration } from '@/world';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

/** "1 card · uncommon or better" */
function rewardText(pack: string | null): string {
  if (!pack) return 'A badge';
  const p = getPack(pack);
  const floor = (Object.keys(p.rarityWeights) as Rarity[]).find((r) => p.rarityWeights[r] > 0)!;
  return `${p.cards} card${p.cards > 1 ? 's' : ''} · ${rarityColors[floor].label.toLowerCase()} or better`;
}

function Row({ entry, onClaim, busy, hint }: { entry: BoardEntry; onClaim: () => void; busy: boolean; hint?: { text: string; onPress: () => void } }) {
  const { def, progress } = entry;
  const goal = target(def.requirement);
  const ready = progress.done && !progress.claimed && !!def.rewardPack;
  return (
    <View style={[styles.row, !progress.done && entry.def.category === 'achievement' && styles.locked]}>
      <View style={[styles.medal, progress.done && styles.medalDone]}>
        <Text style={[styles.medalText, progress.done && { color: colors.bgDeep }]}>{progress.done ? '✓' : def.category === 'daily' ? '◆' : '★'}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.name}>{def.name}</Text>
        <Text style={styles.desc}>{def.description}</Text>
        {goal > 1 && !progress.done ? (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${(progress.count / goal) * 100}%` }]} />
          </View>
        ) : null}
        {hint && !progress.done ? (
          <Pressable onPress={hint.onPress} accessibilityRole="button" hitSlop={6}>
            <Text style={styles.hint}>{hint.text}</Text>
          </Pressable>
        ) : null}
        <Text style={styles.reward}>
          {progress.claimed ? 'Reward claimed' : progress.done ? (def.rewardPack ? 'Done · reward ready' : 'Done') : `${goal > 1 ? `${progress.count} / ${goal} · ` : ''}${rewardText(def.rewardPack)}`}
        </Text>
      </View>
      {ready ? <Button label="Claim" onPress={onClaim} disabled={busy} /> : null}
    </View>
  );
}

/** A nudge under a daily goal that needs something first (shown until it's done). */
function hintFor(e: BoardEntry, deckVariants: number | null, toDrop: () => void): { text: string; onPress: () => void } | undefined {
  const r = e.def.requirement;
  if (r.type === 'variants_scored_in_run' && deckVariants !== null && deckVariants < r.distinct) {
    return { text: `Your Arcade deck has ${deckVariants} different variant${deckVariants === 1 ? '' : 's'}. Add more in your collection ›`, onPress: () => openTab('/collection') };
  }
  if (r.type === 'cards_dropped') return { text: 'Pick a spare and drop it: you also get a mystery card ›', onPress: toDrop };
  return undefined;
}

export default function Objectives() {
  const open = useOpenOnce();
  const [board, setBoard] = useState<Board | null>(null);
  const [won, setWon] = useState<{ name: string; cards: OwnedCard[]; seals: Seal[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [nextIn, setNextIn] = useState(0);

  // The Collector needs 3 different variants in the Arcade deck, not just in the collection.
  const [deckVariants, setDeckVariants] = useState<number | null>(null);

  const refresh = useCallback(() => {
    loadBoard().then(setBoard);
    Promise.all([loadDeck(), loadAllCards()]).then(([saved, cards]) => setDeckVariants(new Set(Object.values(activeDeck(data, saved, cards))).size));
    setNextIn(nextDailyReset(Date.now()) - Date.now());
  }, []);
  useFocusEffect(refresh);

  const claim = async (entry: BoardEntry) => {
    setBusy(true);
    const cards = await claimReward(entry.def.id);
    const seals = cards.length ? await loadGivenSeals(cards) : [];
    setBusy(false);
    if (cards.length) {
      const rare = cards.some((c) => ['epic', 'legendary'].includes(getVariant(data, c.variant).rarity));
      haptic.big();
      playSound(rare ? 'clear' : 'upgrade');
      setWon({ name: entry.def.name, cards, seals });
    }
    refresh();
  };

  const dailyDone = board?.daily.filter((e) => e.progress.done).length ?? 0;
  const achieved = board?.achievements.filter((e) => e.progress.done).length ?? 0;

  return (
    <Screen kicker="TODAY" title="Objectives" intro="Small goals for trying something different. Each one pays out a card variant for your Arcade deck.">

          {won ? (
            <Panel style={styles.won}>
              <Text style={text.kicker}>{won.name.toUpperCase()} · REWARD</Text>
              <View style={styles.wonRow}>
                {won.cards.map((c, i) => {
                  const card = cardFromId(cardId(c.rank, c.suit), c.variant)!;
                  const v = getVariant(data, c.variant);
                  return (
                    <View key={c.unique} style={styles.wonCard}>
                      <View>
                        <CardWithBack card={card} width={78} back={c.back} onPress={() => openCard(card.id, c.variant, c.back)} />
                        <CardSeal seal={won.seals[i]} spoken cardWidth={78} delay={250} />
                      </View>
                      <View pointerEvents="none" style={styles.burst}>
                        <Burst count={18} distance={110} />
                      </View>
                      <Text style={[styles.rarity, { color: rarityColors[v.rarity].edge }]}>{rarityColors[v.rarity].label.toUpperCase()}</Text>
                      <Text style={styles.name}>
                        {v.name} {textGlyphs(cardLabel(card))}
                      </Text>
                      <Text style={styles.desc}>{v.description}</Text>
                      <Text style={styles.backTag}>{backName(c.back).toUpperCase()} BACK</Text>
                    </View>
                  );
                })}
              </View>
              <Button label="To my deck" variant="secondary" onPress={() => openTab('/collection')} />
            </Panel>
          ) : null}

          <SectionLabel right={`${dailyDone} of ${board?.daily.length ?? 3} done · new in ${formatDuration(nextIn)}`}>TODAY</SectionLabel>
          <Panel style={styles.gap}>
            {board?.daily.map((e) => (
              <Row
                key={e.def.id}
                entry={e}
                busy={busy}
                onClaim={() => claim(e)}
                hint={hintFor(e, deckVariants, () => open('/drop'))}
              />
            ))}
          </Panel>

          <SectionLabel right={`${achieved} of ${board?.achievements.length ?? 0}`}>ACHIEVEMENTS</SectionLabel>
          <Panel style={styles.gap}>
            {board?.achievements.map((e) => (
              <Row key={e.def.id} entry={e} busy={busy} onClaim={() => claim(e)} />
            ))}
          </Panel>
          <Text style={text.small}>Progress is kept on this device; rewards are Arcade cards for this device.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  backTag: { color: colors.gold, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  gap: { gap: 12 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  locked: { opacity: 0.6 },
  medal: { width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, borderColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  medalDone: { backgroundColor: colors.gold },
  medalText: { color: colors.gold, fontSize: 16, fontWeight: '900' },
  name: { color: colors.text, fontSize: 16, ...titleStyle() },
  desc: { color: colors.textDim, fontSize: 13 },
  reward: { color: colors.textMute, fontSize: 12, fontWeight: '700' },
  hint: { color: colors.gold, fontSize: 12, fontWeight: '700', lineHeight: 17 },
  track: { height: 6, borderRadius: radius, backgroundColor: colors.bgDeep, overflow: 'hidden', marginTop: 4 },
  fill: { height: '100%', backgroundColor: colors.chips },
  won: { gap: 12, borderColor: colors.gold, alignItems: 'center' },
  wonRow: { flexDirection: 'row', gap: 16, justifyContent: 'center' },
  wonCard: { alignItems: 'center', gap: 4, maxWidth: 160 },
  burst: { position: 'absolute', top: 50, left: 0, right: 0, alignItems: 'center' },
  rarity: { fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
});
