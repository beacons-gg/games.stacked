/**
 * One card cache: what it holds, how far you are, and claiming your card.
 *
 * Beacon can't verify presence, so the app asks you to be within reach (GPS)
 * or to scan the QR code posted at the spot. One card per player and the
 * supply are enforced by the server.
 */
import { variantCardName } from '@/utils/names';
import { collectCache, readCache, subscribeCache, verifyCacheQr } from '@/beacon/caches';
import { SessionExpiredError } from '@/beacon/trust';
import { CardSeal, SEAL_HELP } from '@/components/card-seal';
import { HelpButton, HelpPart } from '@/components/help';
import { useJoinWorld } from '@/components/join-world';
import { PlayingCardView } from '@/components/playing-card';
import { DecoIcon } from '@/components/deco-icons';
import { Badge, Badges, Screen, text } from '@/components/layout';
import { Button, Panel, ProgressBar } from '@/components/ui';
import { mePin, WorldMap } from '@/components/world-map';
import { AwayBadge } from '@/components/nearby-cards';
import { useSealFor } from '@/hooks/use-seal-for';
import { usePlayerPosition } from '@/hooks/use-player-position';
import { cardFromId, cardId, DEFAULT_GAME_DATA, getVariant } from '@/game';
import { useBeacon } from '@/hooks/use-beacon';
import { getPosition } from '@/location/position';
import { playSound } from '@/audio/sfx';
import { colors, radius, titleStyle } from '@/theme';
import { haptic } from '@/utils/haptics';
import { openCard } from '@/utils/navigation';
import { useFormatDistance } from '@/hooks/use-units';
import { CLAIM_RADIUS_M, distanceMeters, parseCacheQr, withinReach, type CacheView } from '@/world';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

type Proof = { kind: 'gps'; distance: number } | { kind: 'qr' } | null;

export default function CacheScreen() {
  const formatDistance = useFormatDistance();
  const { id } = useLocalSearchParams<{ id: string }>();
  const beacon = useBeacon();
  const joinWorld = useJoinWorld();
  const myDid = beacon.wallet?.account.did ?? null;
  const [cache, setCache] = useState<CacheView | null | 'missing' | 'offline'>(null);
  const [distance, setDistance] = useState<number | null>(null);
  const [proof, setProof] = useState<Proof>(null);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [camera, requestCamera] = useCameraPermissions();
  const { you, remember } = usePlayerPosition();
  const sealOf = useSealFor();

  const load = useCallback(async () => {
    try {
      setCache((await readCache(id, myDid)) ?? 'missing');
    } catch {
      setCache('offline');
    }
  }, [id, myDid]);

  useEffect(() => {
    beacon.probe();
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [beacon, load]);

  // Live stock: someone else claiming a card updates the count here.
  useEffect(() => {
    let stop: (() => void) | null = null;
    let cancelled = false;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    subscribeCache(id, () => {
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

  if (cache === null || cache === 'missing' || cache === 'offline') {
    return (
      <Screen kicker="CARD CACHE">
        <Text style={text.body}>
          {cache === null ? 'Opening the cache…' : cache === 'offline' ? 'Can’t reach the shared world right now.' : 'This cache is gone, or it isn’t an official STACKED cache.'}
        </Text>
      </Screen>
    );
  }

  const card = cache.card ? cardFromId(cardId(cache.card.rank, cache.card.suit), cache.card.variant) : null;
  const variant = cache.card ? getVariant(DEFAULT_GAME_DATA, cache.card.variant) : null;
  // While there's one to claim: what it would add to the collection.
  const seal = cache.card && !cache.mine && cache.left > 0 ? sealOf(cache.card) : null;
  const cardName = cache.card ? variantCardName(cache.card.variant, cache.card) : 'a card';

  /** Checks you're within reach. Returns the proof, or null (with a message saying why). */
  const checkDistance = async (): Promise<Proof> => {
    setBusy('locate');
    setMessage(null);
    const r = await getPosition();
    setBusy(null);
    if (!r.ok) {
      setMessage(r.reason === 'denied' ? 'Location is off for STACKED. Scan the code at the cache instead.' : r.message);
      return null;
    }
    await remember(r.position);
    const d = distanceMeters(r.position, cache.location);
    setDistance(d);
    if (withinReach(r.position, cache.location)) {
      const p = { kind: 'gps' as const, distance: d };
      setProof(p);
      return p;
    }
    haptic.fail();
    setMessage(`You’re ${formatDistance(d)} away. Get within ${formatDistance(CLAIM_RADIUS_M)}, or scan the code posted at the cache.`);
    return null;
  };

  const startScan = async () => {
    setMessage(null);
    const p = camera?.granted ? camera : await requestCamera();
    if (!p.granted) return setMessage('Camera is off for STACKED. You can still claim by being within reach.');
    setScanning(true);
  };

  const scanned = (data: string) => {
    setScanning(false);
    const qr = parseCacheQr(data);
    if (qr && verifyCacheQr(qr, cache.id)) {
      haptic.success();
      setProof({ kind: 'qr' });
    } else setMessage('That code isn’t this cache’s code.');
  };

  /** One tap: check you're within reach (unless the code was scanned), then claim. */
  const claim = async () => {
    const wallet = await joinWorld('then claim your card');
    if (!wallet) return;
    if (!proof && !(await checkDistance())) return;
    setBusy('claim');
    setMessage(null);
    try {
      const cards = await collectCache(cache.id, wallet);
      if (cards.length) {
        haptic.big();
        playSound('upgrade');
        setMessage(`${cardName} is yours. It’s in your collection and your Arcade deck.`);
      } else setMessage('The cache is empty: every card has been taken.');
    } catch (err) {
      if (err instanceof SessionExpiredError) beacon.sessionExpired();
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
      load();
    }
  };

  return (
    <Screen kicker="CARD CACHE" title={cache.name} right={<CacheHelp />}>
      <Panel style={styles.cardPanel}>
        {card ? (
          <View>
            <PlayingCardView card={card} width={96} dimmed={!cache.mine && cache.left === 0} onPress={() => openCard(card.id, cache.card!.variant, cache.card!.back)} />
            {seal ? <CardSeal seal={seal} cardWidth={96} flat spoken /> : null}
          </View>
        ) : null}
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.cardName}>{cardName}</Text>
          {variant ? <Text style={text.small}>{variant.description}</Text> : null}
          <Badges>
            <AwayBadge big you={you} at={cache.location} />
            {cache.mine ? (
              <Badge big label="★ YOURS" color={colors.win} accessibilityLabel="You have this card" />
            ) : (
              <Badge big tone="fact" icon="party" label="1 each" accessibilityLabel="One card per player" />
            )}
          </Badges>
          <View style={styles.supply} accessible accessibilityLabel={cache.left ? `${cache.left} of ${cache.supply} left` : 'Empty: every card has been taken'}>
            <Text style={styles.supplyText}>
              {cache.left} / {cache.supply}
            </Text>
            <ProgressBar fraction={cache.left / Math.max(1, cache.supply)} height={8} style={{ flex: 1 }} />
          </View>
        </View>
      </Panel>

      {!cache.mine && cache.left > 0 ? (
        <>
          {proof?.kind === 'qr' ? <Text style={styles.ok}>✓ Cache code scanned.</Text> : null}
          {scanning ? (
            <View style={styles.cameraWrap}>
              <CameraView style={styles.camera} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => scanned(data)} />
              <Button label="Cancel" variant="ghost" onPress={() => setScanning(false)} />
            </View>
          ) : null}
          <Button label={busy === 'locate' ? 'CHECKING YOU’RE NEARBY…' : busy === 'claim' ? 'CLAIMING…' : 'CLAIM MY CARD'} size="lg" disabled={!!busy} onPress={claim} />
          {!proof ? (
            <Pressable onPress={startScan} disabled={!!busy} accessibilityRole="button" accessibilityState={{ disabled: !!busy }} hitSlop={8} style={({ pressed }) => [styles.scan, (pressed || !!busy) && { opacity: 0.6 }]}>
              <DecoIcon name="qr" size={20} color={colors.gold} />
              <Text style={styles.scanText}>Scan its code</Text>
            </Pressable>
          ) : null}
          {distance !== null && !proof ? <Text style={text.small}>Last check: {formatDistance(distance)} away.</Text> : null}
        </>
      ) : null}

      {message ? <Text style={styles.message}>{message}</Text> : null}

      <WorldMap
        center={cache.location}
        zoom={15}
        pins={[{ id: 'cache', lat: cache.location.lat, lng: cache.location.lng, label: cache.name, kind: 'cache' }, ...mePin(you)]}
        style={{ height: 180 }}
      />
    </Screen>
  );
}

function CacheHelp() {
  const formatDistance = useFormatDistance();
  return (
    <HelpButton title="Card caches">
      <HelpPart title="CLAIM YOUR CARD">{`Be within ${formatDistance(CLAIM_RADIUS_M)} of the cache, or scan the code posted there. One card per player, until they run out.`}</HelpPart>
      <HelpPart title="SEALS">{SEAL_HELP}</HelpPart>
      <HelpPart title="WHERE IT LIVES">The cache lives on a Beacon server, which hands out its cards and signs yours over to your Beacon identity, so it follows you to every device.</HelpPart>
    </HelpButton>
  );
}

const styles = StyleSheet.create({
  ok: { color: colors.win, fontSize: 14, fontWeight: '800' },
  message: { color: colors.text, fontSize: 14, textAlign: 'center' },
  cardPanel: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  supply: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  supplyText: { color: colors.textDim, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  scan: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 10 },
  scanText: { color: colors.textDim, fontSize: 15, fontWeight: '800' },
  cardName: { color: colors.text, fontSize: 20, ...titleStyle() },
  cameraWrap: { gap: 6 },
  camera: { height: 260, borderRadius: radius, overflow: 'hidden' },
});
