/**
 * The collection: your personal deck (the variants your Arcade runs carry),
 * a catalogue of every card variant (found and still to find), and the
 * special cards you've met. Tap any card for its details; the pill under a
 * card you own puts it in your deck or takes it out. Challenges always bring
 * their own deck.
 */
import { activeBacks, activeDeck, cardsForVariant, collectibleCount, groupCollection, inDeck, toggleCopy, type CollectionEntry } from '@/collection/deck';
import { CardWithBack } from '@/components/card-with-back';
import { CardSlot } from '@/components/playing-card';
import { backName, BACKS, DEFAULT_BACK, frameFor, type FrameTier } from '@/cosmetics/catalog';
import { Badge, Screen, SectionLabel, text, Tile } from '@/components/layout';
import { Button, Panel } from '@/components/ui';
import { UpgradeCard } from '@/components/upgrade-card';
import { cardFromId, cardLabel, DEFAULT_GAME_DATA as data, type DeckVariants, type PlayingCard, type Rarity } from '@/game';
import { haptic } from '@/utils/haptics';
import { copiesEverOf, loadAllCards, loadCopiesEver, type OwnedCard } from '@/storage/collection';
import { loadDeck, loadDeckBacks, saveDeck, saveDeckBacks } from '@/storage/deck';
import { loadProfile, type Profile } from '@/storage/saves';
import { colors, radius, rarityColors, textGlyphs } from '@/theme';
import { variantCardName } from '@/utils/names';
import { openCard } from '@/utils/navigation';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

const ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
const CARD_W = 52;
const SLOTS = data.rules.variantSlots;
const variantsByRarity = [...data.variants].sort((a, b) => ORDER.indexOf(b.rarity) - ORDER.indexOf(a.rarity));

const cardName = (card: string, variant: string) => variantCardName(variant, cardFromId(card)!);

function OwnedCardTile({ entry, inDeck, onToggle, frame }: { entry: CollectionEntry; inDeck: boolean; onToggle: () => void; frame: FrameTier | null }) {
  const name = `${cardName(entry.card, entry.variant)}, ${backName(entry.back)} back`;
  return (
    <View style={styles.tile}>
      <Pressable
        onPress={() => openCard(entry.card, entry.variant, entry.back)}
        accessibilityRole="button"
        accessibilityLabel={`${name}${entry.copies > 1 ? `, ${entry.copies} copies` : ''}${entry.world ? ', World card' : ''}. Details`}
      >
        <CardWithBack card={entry.playing} width={CARD_W - 6} back={entry.back} frame={frame} />
        {entry.copies > 1 ? <Text style={styles.copies}>×{entry.copies}</Text> : null}
        {entry.world ? <Text style={styles.worldMark}>✦</Text> : null}
      </Pressable>
      <Pressable
        onPress={onToggle}
        hitSlop={{ top: 6, bottom: 10, left: 4, right: 4 }}
        accessibilityRole="switch"
        aria-checked={inDeck}
        accessibilityLabel={`${name} in your deck`}
        style={[styles.pill, inDeck && styles.pillOn]}
      >
        <Text style={[styles.pillText, inDeck && styles.pillTextOn]}>{inDeck ? '✓ DECK' : '+ DECK'}</Text>
      </Pressable>
      {entry.back !== DEFAULT_BACK ? <Text style={styles.backTag}>{backName(entry.back).toUpperCase()}</Text> : null}
    </View>
  );
}

function MissingCardTile({ card, variant }: { card: PlayingCard; variant: string }) {
  return (
    <Pressable
      onPress={() => openCard(card.id, variant)}
      accessibilityRole="button"
      accessibilityLabel={`${cardName(card.id, variant)}, not found yet. Details`}
      style={styles.tile}
    >
      <CardSlot width={CARD_W} label={textGlyphs(cardLabel(card))} />
    </Pressable>
  );
}

export default function Collection() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [owned, setOwned] = useState<OwnedCard[]>([]);
  const [deck, setDeck] = useState<DeckVariants>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [copiesEver, setCopiesEver] = useState<Record<string, number>>({});
  const [deckBacks, setDeckBacks] = useState<Record<string, string>>({});

  useFocusEffect(
    useCallback(() => {
      loadProfile().then(setProfile);
      Promise.all([loadDeck(), loadAllCards(), loadDeckBacks()]).then(([saved, cards, backs]) => {
        const d = activeDeck(data, saved, cards);
        setOwned(cards);
        setDeck(d);
        setDeckBacks(activeBacks(data, d, backs, cards));
        loadCopiesEver().then(setCopiesEver);
      });
    }, []),
  );

  const entries = groupCollection(data, owned);
  // Extra copies that can be dropped: each card keeps one.
  const spares = entries.reduce((n, e) => n + Math.min(e.droppable.length, e.copies - 1), 0);
  const frameOf = (card: PlayingCard) => frameFor(copiesEverOf(copiesEver, { rank: card.rank, suit: card.suit, variant: card.variant! }));
  const seen = new Set(profile?.seenUpgrades ?? []);
  const picked = new Set(profile?.pickedUpgrades ?? []);
  const deckCards = Object.entries(deck);
  // The five deck slots fill the panel's width (column, minus padding and gaps).
  const { width } = useWindowDimensions();
  const DECK_W = Math.min(76, Math.floor((Math.min(width, 560) - 32 - 30 - (SLOTS - 1) * 8) / SLOTS));

  const tap = (e: CollectionEntry) => {
    const { deck: next, backs: nextBacks, change } = toggleCopy(data, deck, deckBacks, e);
    if (change === 'full') {
      haptic.fail();
      setNote(`Your deck is full (${SLOTS} of ${SLOTS}). Take a card out first: tap ✓ DECK under it.`);
      return;
    }
    haptic.select();
    setDeck(next);
    setDeckBacks(nextBacks);
    saveDeck(next);
    saveDeckBacks(nextBacks);
    const name = `${cardName(e.card, e.variant)} (${backName(e.back)} back)`;
    setNote(
      change === 'removed'
        ? `${name} is out of your deck.`
        : change === 'replaced'
          ? `${name} replaces the other ${textGlyphs(cardLabel(cardFromId(e.card)!))} in your deck.`
          : `${name} is in your deck.`,
    );
  };

  return (
    <Screen kicker="YOUR CARDS" title="Collection">
      {/* The deck: what Arcade runs bring. */}
      <SectionLabel style={{ marginTop: 0 }} right={`${deckCards.length} of ${SLOTS} slots`}>
        YOUR ARCADE DECK
      </SectionLabel>
      <Panel style={styles.gap}>
        <View style={styles.slots}>
          {Array.from({ length: SLOTS }, (_, i) => {
            const slot = deckCards[i];
            if (!slot) return <CardSlot key={`empty-${i}`} width={DECK_W} label="+" />;
            const [card, variant] = slot;
            return (
              <Pressable
                key={card}
                onPress={() => openCard(card, variant, deckBacks[card])}
                accessibilityRole="button"
                accessibilityLabel={`${cardName(card, variant)}, ${backName(deckBacks[card])} back, in your deck. Details`}
              >
                <CardWithBack card={cardFromId(card, variant)!} width={DECK_W - 8} back={deckBacks[card]} frame={frameOf(cardFromId(card, variant)!)} />
              </Pressable>
            );
          })}
        </View>
        <Text style={text.small}>
          {entries.length
            ? 'Each variant takes the place of its plain card in every Arcade run. Tap + DECK under a card to bring it; tap any card to see what it’s good for.'
            : 'Your deck is the standard 52 cards. Open your daily pack, finish objectives, or earn cards in the World, then bring up to five of them here.'}
        </Text>
        {note ? <Text style={text.note}>{note}</Text> : null}
      </Panel>

      {spares > 0 ? (
        <Tile
          title="Share your spares"
          detail={`You have ${spares} extra cop${spares === 1 ? 'y' : 'ies'}. Drop them in a stack for a player near you to win.`}
          badge={<Badge label={`${spares} SPARE${spares === 1 ? '' : 'S'}`} />}
          onPress={() => router.push('/drop')}
        />
      ) : null}

      {/* The catalogue. */}
      <SectionLabel right={`${entries.length} of ${collectibleCount(data)} found`}>CARD VARIANTS</SectionLabel>
      {entries.length ? (
        <Text style={text.small}>
          <Text style={{ color: colors.gold }}>✦</Text> World cards follow your Beacon identity to any device. The rest stay on this one.
        </Text>
      ) : null}
      {entries.length ? <Text style={text.small}>Collect 5 copies of a card for a silver frame, 10 for gold. Dropping spares never takes a frame away.</Text> : null}
      {variantsByRarity.map((v) => {
        const mine = entries.filter((e) => e.variant === v.id);
        const all = cardsForVariant(data, v.id);
        const open = expanded === v.id;
        const r = rarityColors[v.rarity];
        const tile = (e: CollectionEntry) => (
          <OwnedCardTile key={`${e.card}:${e.back}`} entry={e} inDeck={inDeck(deck, deckBacks, e)} onToggle={() => tap(e)} frame={frameOf(e.playing)} />
        );
        return (
          <Panel key={v.id} style={[styles.gap, { borderColor: mine.length ? r.edge : colors.line }]}>
            <View style={styles.variantHead}>
              <View style={{ flex: 1 }}>
                <Text style={[text.kicker, { color: r.edge }]}>{r.label.toUpperCase()}</Text>
                <Text style={text.tileTitle}>{v.name}</Text>
              </View>
              <Text style={styles.count}>
                {mine.length} / {all.length * BACKS.length}
              </Text>
            </View>
            <Text style={text.small}>{v.description}</Text>
            <View style={styles.grid}>
              {open
                ? all.flatMap((c) => {
                    const have = mine.filter((e) => e.card === c.id);
                    return have.length ? have.map(tile) : [<MissingCardTile key={c.id} card={c} variant={v.id} />];
                  })
                : [
                    ...mine.map(tile),
                    <Pressable
                      key="more"
                      style={styles.tile}
                      onPress={() => setExpanded(v.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Show all ${all.length} ${v.name} cards`}
                    >
                      <CardSlot width={CARD_W} label={`+${all.length - new Set(mine.map((e) => e.card)).size}`} />
                      <Text style={styles.tileTag}>SHOW ALL</Text>
                    </Pressable>,
                  ]}
            </View>
            {open ? <Button label="Show less" variant="ghost" onPress={() => setExpanded(null)} /> : null}
          </Panel>
        );
      })}

      <SectionLabel right={`${seen.size} of ${data.upgrades.length} met · ${picked.size} played`}>SPECIAL CARDS</SectionLabel>
      <Text style={text.small}>Offered after each round you clear in a run. They change how every hand scores.</Text>
      {ORDER.map((rarity) => {
        const ups = data.upgrades.filter((u) => u.rarity === rarity);
        return ups.length ? (
          <View key={rarity} style={styles.gap}>
            <Text style={[text.kicker, { color: rarityColors[rarity].edge }]}>{rarityColors[rarity].label.toUpperCase()}</Text>
            {ups.map((u) => (
              <UpgradeCard key={u.id} upgrade={u} compact hidden={!seen.has(u.id)} />
            ))}
          </View>
        ) : null;
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 8 },
  slots: { flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  variantHead: { flexDirection: 'row', alignItems: 'flex-end' },
  count: { color: colors.textMute, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  backTag: { color: colors.gold, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  tile: { alignItems: 'center', gap: 4 },
  tileTag: { color: colors.textMute, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  pill: { borderWidth: 1, borderColor: colors.line, borderRadius: radius, paddingHorizontal: 5, paddingVertical: 2, minWidth: CARD_W, alignItems: 'center' },
  pillOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  pillText: { color: colors.textDim, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  pillTextOn: { color: colors.bgDeep },
  worldMark: { position: 'absolute', top: -7, left: -5, color: colors.gold, fontSize: 14, textShadowColor: colors.bgDeep, textShadowRadius: 3 },
  copies: { position: 'absolute', top: -6, right: -6, backgroundColor: colors.gold, color: colors.bgDeep, fontSize: 10, fontWeight: '900', borderRadius: radius, paddingHorizontal: 4, overflow: 'hidden' },
});
