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
import { ClockLabel } from '@/components/deco';
import { Badge, Screen, SectionLabel, text } from '@/components/layout';
import { Button, Diamond, Panel, ProgressBar } from '@/components/ui';
import { cardFromId, cardId, cardLabel, DEFAULT_GAME_DATA as data, getVariant, type Rarity } from '@/game';
import { target } from '@/progress/objectives';
import { loadAllCards, loadGivenSeals, type OwnedCard } from '@/storage/collection';
import { loadDeck } from '@/storage/deck';
import { activeDeck } from '@/collection/deck';
import type { Seal } from '@/collection/seals';
import { claimReward, loadBoard, type Board, type BoardEntry } from '@/storage/progress';
import { colors, rarityColors, textGlyphs, titleStyle } from '@/theme';
import { haptic } from '@/utils/haptics';
import { plural } from '@/utils/names';
import { openCard, openTab, useOpenOnce } from '@/utils/navigation';
import { formatDuration, formatDurationShort } from '@/world';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

/** The reward as a chip in its rarity's colour: a card and UNCOMMON+ ("1 card, uncommon or better" to screen readers). */
function Reward({ pack, claimed }: { pack: string | null; claimed: boolean }) {
  if (claimed) return <Badge label="✓ CLAIMED" tone="mute" accessibilityLabel="Reward claimed" />;
  if (!pack) return <Badge icon="trophy" label="BADGE" tone="mute" />;
  const p = getPack(pack);
  const floor = (Object.keys(p.rarityWeights) as Rarity[]).find((r) => p.rarityWeights[r] > 0)!;
  const { label, edge } = rarityColors[floor];
  return (
    <Badge
      icon="card"
      label={`${p.cards > 1 ? `${p.cards} × ` : ''}${label.toUpperCase()}+`}
      color={edge}
      accessibilityLabel={`${plural(p.cards, 'card', 'cards')}, ${label.toLowerCase()} or better`}
    />
  );
}

/** A Deco diamond: ◆ for today's, ★ for an achievement, gold with a ✓ once done. */
function Medal({ done, daily }: { done: boolean; daily: boolean }) {
  return (
    <View style={styles.medal}>
      <Diamond size={28} color={done ? colors.gold : 'transparent'} style={styles.medalDiamond} />
      <Text style={[styles.medalText, done && { color: colors.bgDeep }]}>{done ? '✓' : daily ? '◆' : '★'}</Text>
    </View>
  );
}

function Row({ entry, onClaim, busy, hint }: { entry: BoardEntry; onClaim: () => void; busy: boolean; hint?: { text: string; onPress: () => void } }) {
  const { def, progress } = entry;
  const goal = target(def.requirement);
  const ready = progress.done && !progress.claimed && !!def.rewardPack;
  return (
    <View style={[styles.row, !progress.done && entry.def.category === 'achievement' && styles.locked]}>
      <Medal done={progress.done} daily={def.category === 'daily'} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={styles.top}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.name}>{def.name}</Text>
            <Text style={styles.desc}>{def.description}</Text>
          </View>
          {ready ? <Button label="Claim" onPress={onClaim} disabled={busy} /> : null}
        </View>
        {goal > 1 && !progress.done ? (
          <View style={styles.progress} accessible accessibilityLabel={`${progress.count} of ${goal}`}>
            <ProgressBar fraction={progress.count / goal} style={{ flex: 1 }} />
            <Text style={text.count}>
              {progress.count}/{goal}
            </Text>
          </View>
        ) : null}
        {hint && !progress.done ? (
          <Pressable onPress={hint.onPress} accessibilityRole="button" hitSlop={6}>
            <Text style={styles.hint}>{hint.text}</Text>
          </Pressable>
        ) : null}
        <View style={styles.rewardRow}>
          <Reward pack={def.rewardPack} claimed={progress.claimed} />
        </View>
      </View>
    </View>
  );
}

/** A nudge under a daily goal that needs something first (shown until it's done). */
function hintFor(e: BoardEntry, deckVariants: number | null, toDrop: () => void): { text: string; onPress: () => void } | undefined {
  const r = e.def.requirement;
  if (r.type === 'variants_scored_in_run' && deckVariants !== null && deckVariants < r.distinct) {
    return { text: `Your Arcade deck has ${deckVariants} different variant${deckVariants === 1 ? '' : 's'}. Add more in your collection ›`, onPress: () => openTab('/collection') };
  }
  if (r.type === 'cards_dropped') return { text: 'Pick a spare and leave it in a stack: you also get a mystery card ›', onPress: toDrop };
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
  const dailyTotal = board?.daily.length ?? 3;
  const achieved = board?.achievements.filter((e) => e.progress.done).length ?? 0;

  return (
    <Screen kicker="EARN CARD VARIANTS" title="Objectives">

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

          <SectionLabel
            right={
              <View style={styles.today} accessible accessibilityLabel={`${dailyDone} of ${dailyTotal} done, new ones in ${formatDuration(nextIn)}`}>
                <Text style={text.count}>
                  {dailyDone}/{dailyTotal} ·
                </Text>
                <ClockLabel>{formatDurationShort(nextIn)}</ClockLabel>
              </View>
            }
          >
            TODAY
          </SectionLabel>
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
  row: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  locked: { opacity: 0.6 },
  medal: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  medalDiamond: { position: 'absolute', borderWidth: 1.5, borderColor: colors.gold },
  medalText: { color: colors.gold, fontSize: 13, fontWeight: '900' },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  rewardRow: { flexDirection: 'row' },
  today: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { color: colors.text, fontSize: 16, ...titleStyle() },
  desc: { color: colors.textDim, fontSize: 13 },
  hint: { color: colors.gold, fontSize: 12, fontWeight: '700', lineHeight: 17 },
  won: { gap: 12, borderColor: colors.gold, alignItems: 'center' },
  wonRow: { flexDirection: 'row', gap: 16, justifyContent: 'center' },
  wonCard: { alignItems: 'center', gap: 4, maxWidth: 160 },
  burst: { position: 'absolute', top: 50, left: 0, right: 0, alignItems: 'center' },
  rarity: { fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
});
