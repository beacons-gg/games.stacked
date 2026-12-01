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
import { backName, DEFAULT_BACK } from '@/cosmetics/catalog';
import { Button, Panel } from '@/components/ui';
import { WorldMap } from '@/components/world-map';
import { DEFAULT_GAME_DATA as data } from '@/game';
import { useBeacon } from '@/hooks/use-beacon';
import { saveArea } from '@/location/area';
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
  return (
    <Screen
      kicker="CARD STACK"
      title={`${n} card${n === 1 ? '' : 's'} to win`}
      intro={`Spare cards players dropped near here. Clear a ${PICKUP_ROUNDS}-round run to win one: first come, first served.`}
    >
      {stack.playing > 0 ? (
        <View style={styles.row}>
          <Badge label="LIVE" tone="win" />
          <Text style={text.small}>
            {stack.playing} other player{stack.playing === 1 ? ' is' : 's are'} playing for these cards right now.
          </Text>
        </View>
      ) : null}

      {won ? (
        <>
          <SectionLabel right="tap one">YOU WON: PICK A CARD</SectionLabel>
          <Panel style={styles.gap}>
            <View style={styles.grid}>
              {stack.cards.map((c) => (
                <Pressable
                  key={c.unique}
                  onPress={() => {
                    haptic.select();
                    setPicked(c.unique);
                  }}
                  accessibilityRole="radio"
                  aria-checked={picked === c.unique}
                  accessibilityLabel={nameOf(c)}
                  style={[styles.pick, picked === c.unique && styles.pickOn]}
                >
                  <CardWithBack card={playingCardOf(c.card)} width={52} back={c.card.back} />
                  {c.official ? <Text style={styles.official}>★</Text> : null}
                  <Text style={isNew(c) ? styles.newTag : styles.haveTag}>{isNew(c) ? 'NEW' : 'HAVE'}</Text>
                  {c.card.back !== DEFAULT_BACK ? <Text style={styles.backTag}>{backName(c.card.back).toUpperCase()}</Text> : null}
                </Pressable>
              ))}
            </View>
            {picked ? (
              <Pressable onPress={() => details(stack.cards.find((c) => c.unique === picked)!)} accessibilityRole="button" hitSlop={6}>
                <Text style={styles.pickedName}>{nameOf(stack.cards.find((c) => c.unique === picked)!)}</Text>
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
          <SectionLabel right={`${n} of ${STACK_CAPACITY}`}>IN THE STACK</SectionLabel>
          <Panel style={styles.gap}>
            <View style={styles.grid}>
              {stack.cards.map((c) => (
                <View key={c.unique} style={styles.pick}>
                  <CardWithBack card={playingCardOf(c.card)} width={52} back={c.card.back} onPress={() => details(c)} />
                  {c.official ? <Text style={styles.official}>★</Text> : null}
                  <Text style={isNew(c) ? styles.newTag : styles.haveTag}>{isNew(c) ? 'NEW' : 'HAVE'}</Text>
                  {c.card.back !== DEFAULT_BACK ? <Text style={styles.backTag}>{backName(c.card.back).toUpperCase()}</Text> : null}
                </View>
              ))}
            </View>
            <Text style={text.small}>
              Tap a card to see it up close: turn it over, see its back and what it does. NEW: you don’t have this card with this back yet. ★ an official card from a challenge or cache.
            </Text>
          </Panel>

          <Button
            label={busy === 'locate' ? 'CHECKING YOU’RE NEARBY…' : saved ? 'CONTINUE YOUR RUN' : 'PLAY FOR A CARD'}
            sublabel={`within ${formatDistance(PICKUP_RADIUS_M)} · clear ${PICKUP_ROUNDS} rounds, then pick one`}
            size="lg"
            disabled={!!busy}
            onPress={play}
          />
        </>
      )}

      {message ? <Text style={styles.message}>{message}</Text> : null}

      <WorldMap center={stack.location} zoom={16} pins={[{ id: 'stack', lat: stack.location.lat, lng: stack.location.lng, label: 'Card stack', kind: 'stack' }]} style={{ height: 180 }} />
      <Text style={text.small}>
        Stacks sit in the middle of a block-sized map square, never where someone stood. They live on a Beacon server; when the last card is taken, the stack closes.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pick: { padding: 3, borderRadius: radius, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', gap: 3 },
  backTag: { color: colors.gold, fontSize: 8, fontWeight: '900', letterSpacing: 1, marginTop: -2 },
  newTag: { color: colors.gold, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  haveTag: { color: colors.textMute, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  pickOn: { borderColor: colors.gold },
  official: { position: 'absolute', top: -4, right: -2, color: colors.gold, fontSize: 14, textShadowColor: colors.bgDeep, textShadowRadius: 3 },
  detailsLink: { color: colors.gold, fontSize: 13, fontWeight: '800', textAlign: 'center', marginTop: 2 },
  pickedName: { color: colors.text, fontSize: 18, textAlign: 'center', ...titleStyle() },
  cardName: { color: colors.text, fontSize: 22, ...titleStyle() },
  won: { alignItems: 'center', gap: 12 },
  message: { color: colors.text, fontSize: 14, textAlign: 'center' },
});
