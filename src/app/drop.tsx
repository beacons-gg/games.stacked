/**
 * Drop a spare card on the map (doc/card-stacks.md). It goes into the stack for
 * the player's map square (about 150 m across), at the square's center, never
 * where the player stands; the first card in a square starts a new stack.
 * Daily-pack, objective and stack cards can be dropped; challenge and cache
 * rewards, and the mystery and Dealer cards earned by sharing, stay with the
 * player. Each card dropped earns a mystery card (src/storage/shares.ts).
 */
import { dropCard, type DropResult } from '@/beacon/stacks';
import { useAgreeToTerms } from '@/components/terms';
import { SessionExpiredError } from '@/beacon/trust';
import { activeBacks, activeDeck, entryKey, groupCollection, inDeck, type CollectionEntry } from '@/collection/deck';
import { LAST_SEAL } from '@/collection/seals';
import { CardSeal } from '@/components/card-seal';
import { CardWithBack } from '@/components/card-with-back';
import { backName } from '@/cosmetics/catalog';
import { openCard } from '@/utils/navigation';
import { variantCardName } from '@/utils/names';
import { IdentityPanel } from '@/components/identity-panel';
import { Screen, SectionLabel, text } from '@/components/layout';
import { Button, Panel } from '@/components/ui';
import { WorldMap } from '@/components/world-map';
import { cardFromId, cardId, DEFAULT_GAME_DATA as data, type DeckVariants } from '@/game';
import { useBeacon } from '@/hooks/use-beacon';
import { saveArea } from '@/location/area';
import { getPosition, getPositionIfAllowed } from '@/location/position';
import { loadAllCards, type OwnedCard } from '@/storage/collection';
import { loadDeck, loadDeckBacks } from '@/storage/deck';
import { colors, radius, titleStyle } from '@/theme';
import { haptic } from '@/utils/haptics';
import { stackCell, stackLocation } from '@/world';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { playSound } from '@/audio/sfx';
import { giftFirstDrop } from '@/storage/cosmetics';
import { recordDrop, shareCounts, useShares, type DropReward } from '@/storage/shares';
import { recordProgress } from '@/storage/progress';
import { RevealCard } from '@/components/pack';

const nameOf = (e: CollectionEntry) => variantCardName(e.variant, e.playing);

interface Done {
  result: DropResult;
  name: string;
  gift: OwnedCard | null;
  /** null: the drop couldn't be recorded on this phone. */
  reward: DropReward | null;
  /** Daily goals the drop completed (Pay It Forward). */
  goals: string[];
}

/** The mystery card a drop earned: face down until tapped, then a tap opens its details. */
function MysteryReveal({ card }: { card: OwnedCard }) {
  return (
    <View style={styles.mystery}>
      <RevealCard
        card={card}
        width={110}
        above={(turned) => <Text style={styles.mysteryKicker}>{turned ? variantCardName(card.variant, card).toUpperCase() : 'A MYSTERY CARD FOR SHARING'}</Text>}
        below={(turned) => <Text style={text.small}>{turned ? 'It’s in your collection, to keep. Tap it for details.' : 'Tap to turn it over.'}</Text>}
      />
    </View>
  );
}

export default function DropScreen() {
  const params = useLocalSearchParams<{ card?: string; variant?: string; back?: string }>();
  const beacon = useBeacon();
  const agreeToTerms = useAgreeToTerms();
  const [entries, setEntries] = useState<CollectionEntry[] | null>(null);
  const [deck, setDeck] = useState<DeckVariants>({});
  const [chosen, setChosen] = useState<string | null>(params.card && params.variant ? entryKey(params.card, params.variant, params.back) : null);
  const [deckBacks, setDeckBacks] = useState<Record<string, string>>({});
  const [spot, setSpot] = useState<{ lat: number; lng: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const shares = useShares();
  const counts = shareCounts(shares ?? []);

  // Already allowed location before? Find the spot without another tap.
  useEffect(() => {
    let cancelled = false;
    getPositionIfAllowed().then((p) => {
      if (!cancelled && p) setSpot((s) => s ?? { lat: p.lat, lng: p.lng });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadCards = useCallback(async () => {
    const [saved, cards, backs] = await Promise.all([loadDeck(), loadAllCards(), loadDeckBacks()]);
    // Spares first: the cards with the most copies.
    setEntries(groupCollection(data, cards).filter((e) => e.droppable.length).sort((a, b) => b.copies - a.copies));
    const d = activeDeck(data, saved, cards);
    setDeck(d);
    setDeckBacks(activeBacks(data, d, backs, cards));
  }, []);
  useFocusEffect(
    useCallback(() => {
      beacon.probe();
      loadCards();
    }, [beacon, loadCards]),
  );

  if (done) {
    return (
      <Screen kicker="DROPPED" title={done.result.placed ? 'You started a stack' : 'It’s in the stack'}>
        <Panel style={styles.gap}>
          <Text style={text.body}>
            {done.name} is in the stack {done.result.placed ? 'you just started ' : ''}near you. Anyone close by can win it by clearing a short run.
          </Text>
          {done.reward?.mystery ? (
            <MysteryReveal card={done.reward.mystery} />
          ) : done.reward ? (
            <Text style={text.small}>You’ve dropped this card before, so no mystery card this time.</Text>
          ) : null}
          {done.goals.length ? (
            <Pressable onPress={() => router.push('/objectives')} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.link}>{done.goals.join(', ')} done: claim your reward ›</Text>
            </Pressable>
          ) : null}
          {done.gift ? (
            <Pressable
              style={styles.unlock}
              onPress={() => openCard(cardId(done.gift!.rank, done.gift!.suit), done.gift!.variant, done.gift!.back)}
              accessibilityRole="button"
            >
              <CardWithBack card={cardFromId(cardId(done.gift.rank, done.gift.suit), done.gift.variant)!} width={52} back="back-deco" />
              <Text style={[text.note, { flex: 1 }]}>
                Thanks for sharing: here’s an Art Deco copy of {done.name}, a card of its own to collect. It’s in your collection ›
              </Text>
            </Pressable>
          ) : null}
          <Button label="OPEN THE STACK" size="lg" onPress={() => router.replace({ pathname: '/stack/[id]', params: { id: done.result.stackId } })} />
          <Button label="Drop another" variant="secondary" onPress={() => setDone(null)} />
          {done.reward && !done.reward.dealerGiven ? (
            <Text style={text.small}>When another player wins it, you get a Dealer-back copy of it. Only sharing earns the Dealer back.</Text>
          ) : null}
        </Panel>
      </Screen>
    );
  }

  const entry = entries?.find((e) => entryKey(e.card, e.variant, e.back) === chosen) ?? null;

  const locate = async () => {
    setBusy('locate');
    setMessage(null);
    const r = await getPosition();
    setBusy(null);
    if (!r.ok) return setMessage(r.reason === 'denied' ? 'Location is off for STACKED, so it can’t place the stack.' : r.message);
    await saveArea(r.position.lat, r.position.lng);
    setSpot({ lat: r.position.lat, lng: r.position.lng });
  };

  const drop = async () => {
    const wallet = beacon.requireWallet();
    if (!entry || !spot) return;
    if (!wallet) return setMessage('Create or unlock your Beacon identity first.');
    if (!(await agreeToTerms())) return;
    setBusy('drop');
    setMessage(null);
    try {
      // Cards won from stacks go back out first; then the oldest daily-pack or objective copy.
      const copy = [...entry.droppable].sort((a, b) => Number(b.origin === 'stack') - Number(a.origin === 'stack'))[0];
      const result = await dropCard(wallet, spot, copy);
      haptic.success();
      playSound('contribute');
      const [reward, goals] = await Promise.all([recordDrop(result.item, result.stackId, copy).catch(() => null), recordProgress({ type: 'card_dropped' })]);
      const gift = await giftFirstDrop(copy);
      // "Drop another" picks from what's left: the copy just dropped is gone, and one left is now the last.
      await loadCards();
      setDone({ result, name: nameOf(entry), gift, reward, goals: goals.map((d) => d.name) });
      setChosen(null);
    } catch (err) {
      if (err instanceof SessionExpiredError) beacon.sessionExpired();
      haptic.fail();
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const lastInDeck = entry && entry.copies === 1 && inDeck(deck, deckBacks, entry);
  const stackAt = spot ? stackLocation(stackCell(spot)) : null;

  return (
    <Screen
      kicker="THE WORLD"
      title="Drop a card"
      intro="Leave a spare card in a stack near you for another player to win. Every card you drop earns a mystery card, and when someone wins it you get a Dealer-back copy."
    >
      {counts.dropped ? (
        <Pressable onPress={() => router.push('/shared')} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>
            Your shared cards: {counts.dropped} dropped, {counts.won} won by other players ›
          </Text>
        </Pressable>
      ) : null}
      {entry ? (
        <Panel style={styles.chosen}>
          <View>
            <CardWithBack card={entry.playing} width={90} back={entry.back} />
            {entry.copies === 1 ? <CardSeal seal={LAST_SEAL} cardWidth={90} delay={150} /> : null}
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.cardName}>{nameOf(entry)}</Text>
            <Text style={text.small}>{backName(entry.back)} back: it goes with the card.</Text>
            <Text style={text.small}>
              You have {entry.copies} cop{entry.copies === 1 ? 'y' : 'ies'}
              {entry.droppable.length < entry.copies ? `, ${entry.droppable.length} you can drop` : ''}.
            </Text>
            {lastInDeck ? <Text style={styles.warn}>It’s your only copy, so it leaves your Arcade deck.</Text> : null}
            <Pressable onPress={() => setChosen(null)} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.link}>Pick another card ›</Text>
            </Pressable>
          </View>
        </Panel>
      ) : (
        <>
          <SectionLabel right={entries ? `${entries.length} you can drop` : undefined}>YOUR CARDS</SectionLabel>
          <Panel style={styles.gap}>
            {entries === null ? (
              <Text style={text.small}>…</Text>
            ) : entries.length === 0 ? (
              <Text style={text.small}>Nothing to drop yet. Daily-pack, objective and stack cards can be dropped; challenge and cache rewards, and cards earned by sharing, stay with you.</Text>
            ) : (
              <View style={styles.grid}>
                {entries.map((e) => (
                  <Pressable
                    key={entryKey(e.card, e.variant, e.back)}
                    onPress={() => setChosen(entryKey(e.card, e.variant, e.back))}
                    accessibilityRole="button"
                    accessibilityLabel={`${nameOf(e)}, ${backName(e.back)} back, ${e.copies === 1 ? 'your only copy' : `${e.copies} copies`}`}
                    style={styles.tile}
                  >
                    <CardWithBack card={e.playing} width={48} back={e.back} still />
                    {e.copies > 1 ? <Text style={styles.copies}>×{e.copies}</Text> : null}
                  </Pressable>
                ))}
              </View>
            )}
            <Text style={text.small}>Spares first. Stacks sit in the middle of your block-sized map square, never where you stand.</Text>
          </Panel>
        </>
      )}

      {entry ? (
        <>
          <IdentityPanel hideReady reason="A dropped card is signed by your Beacon identity, so everyone can see it’s real." />
          {stackAt ? (
            <>
              <WorldMap center={stackAt} zoom={16} pins={[{ id: 'stack', lat: stackAt.lat, lng: stackAt.lng, label: 'Stack', kind: 'stack' }]} style={{ height: 180 }} />
              <Button
                label={busy === 'drop' ? 'Dropping…' : 'DROP IT HERE'}
                size="lg"
                disabled={!!busy || beacon.status !== 'ready'}
                onPress={drop}
              />
            </>
          ) : (
            <Button label={busy === 'locate' ? 'Finding your spot…' : 'Find my spot'} size="lg" disabled={!!busy} onPress={locate} />
          )}
        </>
      ) : null}

      {message ? <Text style={styles.message}>{message}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { alignItems: 'center' },
  copies: { position: 'absolute', top: -6, right: -6, backgroundColor: colors.gold, color: colors.bgDeep, fontSize: 10, fontWeight: '900', borderRadius: radius, paddingHorizontal: 4, overflow: 'hidden' },
  chosen: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  cardName: { color: colors.text, fontSize: 20, ...titleStyle() },
  warn: { color: colors.gold, fontSize: 13, lineHeight: 18 },
  link: { color: colors.gold, fontSize: 13, fontWeight: '800', marginTop: 2 },
  message: { color: colors.text, fontSize: 14, textAlign: 'center' },
  unlock: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mystery: { alignItems: 'center', gap: 8, paddingVertical: 6 },
  mysteryKicker: { color: colors.gold, fontSize: 11, fontWeight: '900', letterSpacing: 1.4 },
});
