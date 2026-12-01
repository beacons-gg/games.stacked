/**
 * Card details: what one card variant does and what it's good for.
 * Opened from any card: the collection, the deck, a pack, a reward, a cache.
 * Works for cards you don't own yet too (what it would do, where to find it).
 */
import { cardInsights, variantOdds } from '@/collection/insights';
import { activeBacks, activeDeck, groupCollection, inDeck, toggleCopy } from '@/collection/deck';
import { DAILY_PACK, REWARD_PACK, REWARD_RARE_PACK } from '@/collection/packs';
import { Badge, Screen, SectionLabel, text } from '@/components/layout';
import { CardViewer } from '@/components/card-viewer';
import { backName, DEALER_BACK, DEFAULT_BACK, frameFor, nextFrame, normalizeBack } from '@/cosmetics/catalog';
import { Button, Panel } from '@/components/ui';
import { UpgradeChip } from '@/components/upgrade-card';
import { cardFromId, cardLabel, DEFAULT_GAME_DATA as data, getVariant, type DeckVariants } from '@/game';
import { ACHIEVEMENTS, DAILY_OBJECTIVES } from '@/progress/data';
import { copiesEverOf, loadAllCards, loadCopiesEver, type OwnedCard } from '@/storage/collection';
import { loadDeck, loadDeckBacks, saveDeck, saveDeckBacks } from '@/storage/deck';
import { loadBoard } from '@/storage/progress';
import { colors, formatScore, rarityColors, textGlyphs, titleStyle } from '@/theme';
import { openCard } from '@/utils/navigation';
import { haptic } from '@/utils/haptics';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

const SLOTS = data.rules.variantSlots;
const pct = (x: number) => (x >= 0.01 ? `${Math.round(x * 100)}%` : `${(x * 100).toFixed(1)}%`);

export default function CardDetails() {
  const params = useLocalSearchParams<{ card: string; variant: string; back?: string }>();
  // Which copy: its back is part of the card (an Art Deco Foil 7♥ is its own card to collect).
  const back = normalizeBack(params.back);
  const variant = data.variants.find((v) => v.id === params.variant);
  const playing = variant ? cardFromId(params.card, variant.id) : null;

  const [owned, setOwned] = useState<OwnedCard[] | null>(null);
  const [deck, setDeck] = useState<DeckVariants>({});
  const [deckBacks, setDeckBacks] = useState<Record<string, string>>({});
  const [today, setToday] = useState<Set<string>>(new Set());
  const [note, setNote] = useState<string | null>(null);
  const [copiesEver, setCopiesEver] = useState<Record<string, number>>({});

  useFocusEffect(
    useCallback(() => {
      Promise.all([loadDeck(), loadAllCards(), loadDeckBacks()]).then(([saved, cards, backs]) => {
        const d = activeDeck(data, saved, cards);
        setOwned(cards);
        setDeck(d);
        setDeckBacks(activeBacks(data, d, backs, cards));
        loadCopiesEver().then(setCopiesEver);
      });
      loadBoard().then((b) => setToday(new Set(b.daily.map((e) => e.def.id))));
    }, []),
  );

  const insights = useMemo(
    () => (playing && variant ? cardInsights(data, playing.id, variant.id, [...DAILY_OBJECTIVES, ...ACHIEVEMENTS]) : null),
    [playing, variant],
  );

  if (!variant || !playing || !insights) {
    return (
      <Screen title="Card not found">
        <Text style={text.body}>This card isn’t in this version of STACKED.</Text>
      </Screen>
    );
  }

  const r = rarityColors[variant.rarity];
  const ever = Math.max(copiesEverOf(copiesEver, { rank: playing.rank, suit: playing.suit, variant: variant.id }), 0);
  const frame = frameFor(ever);
  const next = nextFrame(ever);
  const label = textGlyphs(cardLabel(playing));
  const name = `${variant.name} ${label}`;
  const entries = owned ? groupCollection(data, owned) : [];
  const entry = entries.find((e) => e.card === playing.id && e.variant === variant.id && e.back === back);
  // The same card with its other backs: separate cards to collect.
  const otherBacks = entries.filter((e) => e.card === playing.id && e.variant === variant.id && e.back !== back);
  const copy = { card: playing.id, variant: variant.id, back };
  const isInDeck = inDeck(deck, deckBacks, copy);
  const sameCardOtherBack = !isInDeck && deck[playing.id] === variant.id;
  const occupying = !isInDeck && !sameCardOtherBack && deck[playing.id] ? getVariant(data, deck[playing.id]) : null;
  const full = !isInDeck && !sameCardOtherBack && !occupying && Object.keys(deck).length >= SLOTS;

  const toggle = () => {
    const { deck: next, backs: nextBacks, change } = toggleCopy(data, deck, deckBacks, copy);
    if (change === 'full') {
      haptic.fail();
      return setNote(`Your deck is full (${SLOTS} of ${SLOTS}). Take a card out in your collection first.`);
    }
    haptic.select();
    setDeck(next);
    setDeckBacks(nextBacks);
    saveDeck(next);
    saveDeckBacks(nextBacks);
    setNote(change === 'removed' ? `${name} is out of your deck.` : `${name} with the ${backName(back)} back is in your deck for every Arcade run.`);
  };

  const odds = [
    { name: 'Daily Pack', odds: variantOdds(data, DAILY_PACK, variant.id) },
    { name: 'Objective rewards', odds: variantOdds(data, REWARD_PACK, variant.id) },
    { name: 'Achievement rewards', odds: variantOdds(data, REWARD_RARE_PACK, variant.id) },
  ].filter((o) => o.odds > 0);

  return (
    <Screen kicker={`${r.label.toUpperCase()} · CARD VARIANT`} kickerColor={r.edge} title={name} intro={`${backName(back)} back`}>
      {/* The card and its rule. */}
      <CardViewer card={playing} width={150} frame={frame} back={back} dimmed={owned !== null && !entry} />
      <View style={styles.hero}>
        <View style={styles.heroText}>
          <Text style={styles.effect}>{variant.description}</Text>
          <Text style={text.body}>Takes the place of your plain {label} in Arcade runs.</Text>
          {insights.tip ? <Text style={text.small}>{insights.tip}</Text> : null}
        </View>
      </View>

      {/* Yours, or not yet. */}
      {owned === null ? null : entry ? (
        <Panel style={styles.gap}>
          <View style={styles.row}>
            <Text style={[text.kicker, { flex: 1 }]}>YOURS{entry.copies > 1 ? ` · ${entry.copies} COPIES` : ''}</Text>
            {isInDeck ? <Badge label="IN YOUR DECK" /> : null}
          </View>
          <Text style={text.body}>
            {entry.world ? (
              <>
                <Text style={{ color: colors.gold }}>✦ World card.</Text> Signed to your Beacon identity, so it follows you to any device.
              </>
            ) : (
              'Device card: it lives on this phone and plays in Arcade runs here.'
            )}
          </Text>
          <Text style={text.small}>
            From {entry.sources.join(', ')} · first found {new Date(entry.firstAt).toLocaleDateString()}
          </Text>
          <Text style={frame === 'gold' ? styles.goldNote : text.small}>
            {ever} cop{ever === 1 ? 'y' : 'ies'} collected ever
            {next ? ` · ${next.tier} frame at ${next.copies}` : ' · gold frame earned'}
            {frame === 'silver' ? ' · silver frame earned' : ''}
          </Text>
          <Button
            label={
              isInDeck
                ? 'Take it out of my deck'
                : sameCardOtherBack
                  ? `Use this ${backName(back)} back in my deck`
                  : occupying
                    ? `Swap it for ${occupying.name} ${label}`
                    : 'Put it in my deck'
            }
            sublabel={isInDeck || sameCardOtherBack ? undefined : `${Object.keys(deck).length} of ${SLOTS} deck slots used`}
            variant={isInDeck ? 'secondary' : 'primary'}
            disabled={full}
            onPress={toggle}
          />
          {full ? <Text style={text.small}>Your deck is full. Take a card out in your collection to make room.</Text> : null}
          {entry.droppable.length ? (
            <Button
              label="Drop a copy on the map"
              sublabel={entry.copies > 1 ? `you have ${entry.copies}: share a spare` : 'someone nearby can win it'}
              variant="secondary"
              onPress={() => router.push({ pathname: '/drop', params: { card: playing.id, variant: variant.id, back } })}
            />
          ) : back === DEALER_BACK ? (
            <Text style={text.small}>Dealer cards are a thank-you for sharing, so they stay with you: they can’t be dropped.</Text>
          ) : null}
          {note ? <Text style={text.note}>{note}</Text> : null}
          {otherBacks.map((o) => (
            <Pressable key={o.back} onPress={() => openCard(o.card, o.variant, o.back)} accessibilityRole="button" hitSlop={6}>
              <Text style={styles.link}>
                You also have {o.copies} with the {backName(o.back)} back ›
              </Text>
            </Pressable>
          ))}
        </Panel>
      ) : (
        <Panel style={styles.gap}>
          <Text style={text.kicker}>NOT FOUND YET</Text>
          <Text style={text.body}>
            {variant.name} cards come from packs, objective rewards, and sometimes community challenges and card caches in the World.
          </Text>
          {back !== DEFAULT_BACK ? (
            <Text style={text.small}>
              {backName(back)} backs: about 1 in 6 daily-pack and objective cards. Your first drop in a stack also earns an {backName(back)} copy of that card.
            </Text>
          ) : null}
          {odds.map((o) => (
            <View key={o.name} style={styles.row}>
              <Text style={[text.body, { flex: 1 }]}>{o.name}</Text>
              <Text style={styles.num}>{pct(o.odds)} of cards are {variant.name}</Text>
            </View>
          ))}
        </Panel>
      )}

      {/* The numbers. */}
      <SectionLabel right={`plain → ${variant.name}${insights.examples[0]?.average ? ' (average)' : ''}`}>WHAT IT ADDS</SectionLabel>
      <Panel style={styles.gap}>
        {insights.examples.map((e) => {
          const gain = e.boosted - e.plain;
          return (
            <View key={e.hand} style={styles.row}>
              <Text style={[text.body, { flex: 1 }]}>{textGlyphs(e.label)}</Text>
              <Text style={styles.plain}>{formatScore(e.plain)}</Text>
              <Text style={styles.arrow}>→</Text>
              <Text style={styles.num}>{formatScore(e.boosted)}</Text>
              <Text style={[styles.gain, gain <= 0 && { color: colors.textMute }]}>{gain > 0 ? `+${Math.round((gain / e.plain) * 100)}%` : '—'}</Text>
            </View>
          );
        })}
        <Text style={text.small}>
          The same hand with a plain {label}, then with this card. No special cards: they stack on top.
          {insights.examples[0]?.average ? ' Lucky is a coin flip, so these are averages.' : ''}
        </Text>
      </Panel>

      {/* Special cards. */}
      {insights.upgrades.length ? (
        <>
          <SectionLabel>WORKS WITH THESE SPECIAL CARDS</SectionLabel>
          <Panel style={styles.gap}>
            {insights.upgrades.map(({ upgrade, why }) => (
              <View key={upgrade.id} style={styles.synergy}>
                <UpgradeChip upgrade={upgrade} size={44} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={text.heading}>{upgrade.name}</Text>
                  <Text style={text.small}>{textGlyphs(upgrade.description)}</Text>
                  <Text style={styles.why}>{textGlyphs(why)}</Text>
                </View>
              </View>
            ))}
            <Text style={text.small}>Special cards are offered after each round you clear in a run.</Text>
          </Panel>
        </>
      ) : null}

      {/* Objectives. */}
      {insights.objectives.length ? (
        <>
          <SectionLabel>HELPS WITH</SectionLabel>
          <Panel style={styles.gap}>
            {insights.objectives.map((o) => (
              <View key={o.id} style={styles.row}>
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={styles.objName}>{o.name}</Text>
                  <Text style={text.small}>{textGlyphs(o.description)}</Text>
                </View>
                {o.category === 'achievement' ? <Badge label="ACHIEVEMENT" tone="mute" /> : today.has(o.id) ? <Badge label="TODAY" /> : <Badge label="DAILY" tone="mute" />}
              </View>
            ))}
          </Panel>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hero: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  heroText: { flex: 1, gap: 6 },
  effect: { color: colors.text, fontSize: 19, lineHeight: 25, ...titleStyle() },
  link: { color: colors.gold, fontSize: 13, fontWeight: '800' },
  goldNote: { color: colors.gold, fontSize: 12, fontWeight: '800', lineHeight: 17 },
  plain: { color: colors.textMute, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  arrow: { color: colors.textMute, fontSize: 13 },
  num: { color: colors.text, fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
  gain: { color: colors.win, fontSize: 13, fontWeight: '900', minWidth: 48, textAlign: 'right', fontVariant: ['tabular-nums'] },
  synergy: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  why: { color: colors.gold, fontSize: 13, lineHeight: 18 },
  objName: { color: colors.text, fontSize: 15, fontWeight: '800' },
});
