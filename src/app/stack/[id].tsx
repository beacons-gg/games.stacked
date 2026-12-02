/**
 * A card stack (doc/card-stacks.md): spare cards players dropped near here.
 * Anyone within reach wins one by clearing a two-round run; after a win the
 * player picks any card still in the stack. First come, first served: the stack
 * lives on a Beacon server, and taking its last card closes it.
 */
import { announcePlaying, readStack, subscribeStack, takeCard } from '@/beacon/stacks';
import { SessionExpiredError } from '@/beacon/trust';
import { playSound } from '@/audio/sfx';
import { IdentityPanel } from '@/components/identity-panel';
import { Badge, Screen, SectionLabel, text } from '@/components/layout';
import { CardWithBack } from '@/components/card-with-back';
import { HelpButton, HelpPart } from '@/components/help';
import { backName } from '@/cosmetics/catalog';
import { Button, Panel } from '@/components/ui';
import { WorldMap } from '@/components/world-map';
import { DEFAULT_GAME_DATA as data } from '@/game';
import { useBeacon } from '@/hooks/use-beacon';
import { loadArea, saveArea } from '@/location/area';
import { getPosition } from '@/location/position';
import { loadStackWin, spendStackWin } from '@/storage/stack-wins';
import { entryKey, ownedKeys } from '@/collection/deck';
import { loadAllCards } from '@/storage/collection';
import { loadRun } from '@/storage/saves';
import { colors, radius, titleStyle } from '@/theme';
import { haptic } from '@/utils/haptics';
import { variantCardName } from '@/utils/names';
import { openCard } from '@/utils/navigation';
import { distanceMeters, formatDistance, PICKUP_RADIUS_M, PICKUP_ROUNDS, playingCardOf, STACK_CAPACITY, withinReach, type StackCard, type StackView } from '@/world';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

const nameOf = (c: StackCard) => `${variantCardName(c.card.variant, c.card)} · ${backName(c.card.back)} back`;

export default function StackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const beacon = useBeacon();
  const myDid = beacon.wallet?.account.did ?? null;
  const [stack, setStack] = useState<StackView | null | 'gone' | 'offline'>(null);
  const [won, setWon] = useState(false);
  const [saved, setSaved] = useState(false);
  const [near, setNear] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [taken, setTaken] = useState<StackCard | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [mine, setMine] = useState<Set<string>>(new Set());
  /** Where the player last was (if they've shared it), to say how far the stack is. */
  const [you, setYou] = useState<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    loadArea().then((a) => a?.fromDevice && setYou({ lat: a.lat, lng: a.lng }));
  }, []);
  const isNew = (c: StackCard) => !mine.has(entryKey(playingCardOf(c.card).id, c.card.variant, c.card.back));
  const details = (c: StackCard) => openCard(playingCardOf(c.card).id, c.card.variant, c.card.back);

  const load = useCallback(async () => {
    try {
      setStack((await readStack(id, myDid)) ?? 'gone');
    } catch {
      setStack('offline');
    }
  }, [id, myDid]);

  useEffect(() => {
    beacon.probe();
  }, [beacon]);

  // Coming back from the pickup run: a win shows the picker.
  useFocusEffect(
    useCallback(() => {
      load();
      loadStackWin(id).then((w) => setWon(!!w));
      loadRun(`challenge:stack:${id}`).then((r) => setSaved(!!r));
      loadAllCards().then((cards) => setMine(ownedKeys(data, cards)));
    }, [id, load]),
  );

  // Live: someone taking a card (or adding one) updates the stack here.
  useEffect(() => {
    let stop: (() => void) | null = null;
    let cancelled = false;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    subscribeStack(id, () => {
      clearTimeout(debounce);
      debounce = setTimeout(load, 200);
    })
      .then((s) => (cancelled ? s() : (stop = s)))
      .catch(() => {});
    return () => {
      cancelled = true;
      clearTimeout(debounce);
      stop?.();
    };
  }, [id, load]);

  if (taken) {
    return (
      <Screen kicker="CARD STACK" title="It’s yours">
        <Panel style={styles.won}>
          <CardWithBack card={playingCardOf(taken.card)} width={120} back={taken.card.back} onPress={() => details(taken)} />
          <Text style={styles.cardName}>{nameOf(taken)}</Text>
          <Text style={[text.body, { textAlign: 'center' }]}>
            It’s in your collection and can go in your Arcade deck. Got a spare? Drop it in a stack for someone else.
          </Text>
          <Button label="SEE WHAT IT’S GOOD FOR" size="lg" onPress={() => details(taken)} style={{ alignSelf: 'stretch' }} />
          <Button label="Your collection" variant="secondary" onPress={() => router.push('/collection')} style={{ alignSelf: 'stretch' }} />
        </Panel>
      </Screen>
    );
  }

  if (stack === null || stack === 'gone' || stack === 'offline') {
    return (
      <Screen kicker="CARD STACK" title={stack === 'gone' ? 'The stack is empty' : 'Card stack'}>
        <Text style={text.body}>
          {stack === null
            ? 'Opening the stack…'
            : stack === 'offline'
              ? 'Can’t reach the shared world right now.'
              : 'Someone took the last card, so the stack is gone. Drop a spare card nearby to start a new one.'}
        </Text>
      </Screen>
    );
  }

  /** One tap: check you're near the stack (once per visit), then start the pickup run. */
  const play = async () => {
    if (near === null) {
      setBusy('locate');
      setMessage(null);
      const r = await getPosition();
      setBusy(null);
      if (!r.ok) return setMessage(r.reason === 'denied' ? 'Location is off for STACKED, so it can’t tell you’re near the stack.' : r.message);
      await saveArea(r.position.lat, r.position.lng);
      setYou({ lat: r.position.lat, lng: r.position.lng });
      const d = distanceMeters(r.position, stack.location);
      if (!withinReach(r.position, stack.location)) {
        haptic.fail();
        return setMessage(`You’re ${formatDistance(d)} away. Get within ${formatDistance(PICKUP_RADIUS_M)} to play for a card.`);
      }
      setNear(d);
    }
    const wallet = beacon.requireWallet();
    if (wallet) announcePlaying(wallet, stack.id, stack.cards.map((c) => c.unique));
    router.push({ pathname: '/run', params: { mode: saved ? 'continue' : 'new', stack: stack.id } });
  };

  const take = async () => {
    const card = stack.cards.find((c) => c.unique === picked);
    const wallet = beacon.requireWallet();
    if (!card) return;
    if (!wallet) return setMessage('Unlock your Beacon identity first.');
    setBusy('take');
    setMessage(null);
    try {
      await takeCard(wallet, stack.id, card.unique);
      await spendStackWin(stack.id);
      haptic.big();
      playSound('upgrade');
      setTaken(card);
    } catch (err) {
      if (err instanceof SessionExpiredError) beacon.sessionExpired();
      haptic.fail();
      setPicked(null);
      setMessage(err instanceof Error ? err.message : String(err));
      load();
    } finally {
      setBusy(null);
    }
  };

  const n = stack.cards.length;
  const away = you ? distanceMeters(you, stack.location) : null;
  const pickedCard = stack.cards.find((c) => c.unique === picked);
  return (
    <Screen kicker="CARD STACK" title={`${n} card${n === 1 ? '' : 's'} to win`} right={<StackHelp />}>
      <View style={styles.row}>
        {away !== null ? <Badge label={`${formatDistance(away).toUpperCase()} AWAY`} tone={withinReach(you!, stack.location) ? 'win' : 'mute'} /> : null}
        {stack.playing > 0 ? <Badge label={`${stack.playing} PLAYING NOW`} tone="win" /> : null}
        <Text style={[text.small, { flex: 1 }]}>Clear a {PICKUP_ROUNDS}-round run to win one. First come, first served.</Text>
      </View>

      {won ? (
        <>
          <SectionLabel right="tap one">YOU WON: PICK A CARD</SectionLabel>
          <Panel style={styles.gap}>
            <View style={styles.grid}>
              {stack.cards.map((c) => (
                <StackTile
                  key={c.unique}
                  c={c}
                  isNew={isNew(c)}
                  picked={picked === c.unique}
                  onPress={() => {
                    haptic.select();
                    setPicked(c.unique);
                  }}
                />
              ))}
            </View>
            {pickedCard ? (
              <Pressable onPress={() => details(pickedCard)} accessibilityRole="button" hitSlop={6}>
                <Text style={styles.pickedName}>{nameOf(pickedCard)}</Text>
                <Text style={styles.detailsLink}>See it up close ›</Text>
              </Pressable>
            ) : null}
            <Button
              label={busy === 'take' ? 'Taking…' : picked ? 'TAKE THIS CARD' : 'Pick a card'}
              size="lg"
              disabled={!picked || !!busy || beacon.status !== 'ready'}
              onPress={take}
            />
            <IdentityPanel hideReady reason="Taking a card is signed by your Beacon identity." />
          </Panel>
        </>
      ) : (
        <>
          <Button
            label={busy === 'locate' ? 'CHECKING YOU’RE NEARBY…' : saved ? 'CONTINUE YOUR RUN' : 'PLAY FOR A CARD'}
            sublabel={`within ${formatDistance(PICKUP_RADIUS_M)} · clear ${PICKUP_ROUNDS} rounds, then pick one`}
            size="lg"
            disabled={!!busy}
            onPress={play}
          />
          {message ? <Text style={styles.message}>{message}</Text> : null}

          <SectionLabel right={`${n} of ${STACK_CAPACITY}`}>IN THE STACK</SectionLabel>
          <Panel style={styles.gap}>
            <View style={styles.grid}>
              {stack.cards.map((c) => (
                <StackTile key={c.unique} c={c} isNew={isNew(c)} onPress={() => details(c)} />
              ))}
            </View>
          </Panel>
        </>
      )}

      {won && message ? <Text style={styles.message}>{message}</Text> : null}

      <WorldMap
        center={stack.location}
        zoom={15}
        pins={[{ id: 'stack', lat: stack.location.lat, lng: stack.location.lng, label: 'Card stack', kind: 'stack' }, ...(you ? [{ id: 'me', lat: you.lat, lng: you.lng, label: 'You', kind: 'me' as const }] : [])]}
        style={{ height: 180 }}
      />
    </Screen>
  );
}

const TILE_CARD = 52;

/**
 * A card in the stack. Every tile is the same size (the card with its back
 * peeking out, then one line: NEW or HAVE, ★ for an official card), so the
 * rows line up like the collection's. Picking (after a win) rings the tile;
 * otherwise a tap opens the card up close.
 */
function StackTile({ c, isNew, picked, onPress }: { c: StackCard; isNew: boolean; picked?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={picked === undefined ? 'button' : 'radio'}
      aria-checked={picked}
      accessibilityLabel={`${nameOf(c)}${c.official ? ', official' : ''}${isNew ? ', new to you' : ', you have it'}`}
      style={({ pressed }) => [styles.pick, picked && styles.pickOn, pressed && { opacity: 0.7 }]}
    >
      <View pointerEvents="none">
        <CardWithBack card={playingCardOf(c.card)} width={TILE_CARD} back={c.card.back} />
      </View>
      <Text style={isNew ? styles.newTag : styles.haveTag}>
        {c.official ? '★ ' : ''}
        {isNew ? 'NEW' : 'HAVE'}
      </Text>
    </Pressable>
  );
}

function StackHelp() {
  return (
    <HelpButton title="Card stacks">
      <HelpPart title="WIN A CARD">{`Spare cards players dropped near here. Clear a ${PICKUP_ROUNDS}-round run within ${formatDistance(PICKUP_RADIUS_M)} of the stack, then pick any card still in it. First come, first served.`}</HelpPart>
      <HelpPart title="NEW AND HAVE">NEW: you don’t have this card with this back yet. ★: an official card, from a challenge or a cache. Tap a card to turn it over and see what it does.</HelpPart>
      <HelpPart title="WHERE IT IS">Stacks sit in the middle of a block-sized map square, never where someone stood. They live on a Beacon server; when the last card is taken, the stack closes.</HelpPart>
    </HelpButton>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pick: { padding: 3, borderRadius: radius, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', gap: 3 },
  newTag: { color: colors.gold, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  haveTag: { color: colors.textMute, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  pickOn: { borderColor: colors.gold },
  detailsLink: { color: colors.gold, fontSize: 13, fontWeight: '800', textAlign: 'center', marginTop: 2 },
  pickedName: { color: colors.text, fontSize: 18, textAlign: 'center', ...titleStyle() },
  cardName: { color: colors.text, fontSize: 22, ...titleStyle() },
  won: { alignItems: 'center', gap: 12 },
  message: { color: colors.text, fontSize: 14, textAlign: 'center' },
});
