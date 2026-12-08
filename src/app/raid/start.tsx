/**
 * Start a raid (doc/raids.md): spend a raid pass to open a 20-minute raid at
 * the center of the player's map square. The pass is gone once the raid
 * starts, whether or not the House falls.
 */
import { startRaid } from '@/beacon/raids';
import { useAgreeToTerms } from '@/components/terms';
import { SessionExpiredError } from '@/beacon/trust';
import { IdentityPanel } from '@/components/identity-panel';
import { PassProgress } from '@/components/raid-tile';
import { Screen, text } from '@/components/layout';
import { Button, Panel } from '@/components/ui';
import { WorldMap } from '@/components/world-map';
import { useBeacon } from '@/hooks/use-beacon';
import { saveArea } from '@/location/area';
import { getPosition, getPositionIfAllowed } from '@/location/position';
import { spendPass, useRaidPasses } from '@/storage/raids';
import { loadRun } from '@/storage/saves';
import { colors, formatScore } from '@/theme';
import { haptic } from '@/utils/haptics';
import { playSound } from '@/audio/sfx';
import { RAID_OPEN_SEC, RAID_PARTY_MAX, raidTarget, stackCell, stackLocation } from '@/world';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

export default function StartRaidScreen() {
  const beacon = useBeacon();
  const agreeToTerms = useAgreeToTerms();
  const passes = useRaidPasses();
  const [spot, setSpot] = useState<{ lat: number; lng: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  /** An Arcade run in progress: the way to a pass is to finish it, not start another. */
  const [saved, setSaved] = useState(false);
  useFocusEffect(
    useCallback(() => {
      loadRun().then((r) => setSaved(!!r));
    }, []),
  );

  useEffect(() => {
    beacon.probe();
    let cancelled = false;
    getPositionIfAllowed().then((p) => !cancelled && p && setSpot((s) => s ?? { lat: p.lat, lng: p.lng }));
    return () => {
      cancelled = true;
    };
  }, [beacon]);

  const locate = async () => {
    setBusy('locate');
    setMessage(null);
    const r = await getPosition();
    setBusy(null);
    if (!r.ok) return setMessage(r.reason === 'denied' ? 'Location is off for STACKED, so it can’t place the raid.' : r.message);
    await saveArea(r.position.lat, r.position.lng);
    setSpot({ lat: r.position.lat, lng: r.position.lng });
  };

  const start = async () => {
    const wallet = beacon.requireWallet();
    if (!spot) return;
    if (!wallet) return setMessage('Create or unlock your Beacon identity first.');
    if (!(await agreeToTerms())) return;
    setBusy('start');
    setMessage(null);
    try {
      const id = await startRaid(wallet, spot);
      // The raid is open: go to it even if the phone can't save the spent pass (rare).
      await spendPass(id).catch(() => {});
      haptic.big();
      playSound('clear');
      router.replace({ pathname: '/raid/[id]', params: { id } });
    } catch (err) {
      if (err instanceof SessionExpiredError) beacon.sessionExpired();
      haptic.fail();
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const count = passes?.passes ?? 0;
  const at = spot ? stackLocation(stackCell(spot)) : null;
  return (
    <Screen
      kicker="RAID"
      title="Start a raid"
      intro={`Open a raid here for ${RAID_OPEN_SEC / 60} minutes. Up to ${RAID_PARTY_MAX} players nearby play short raid runs, as many as they like, to break the House together. Beat it and everyone who played gets the same card.`}
    >
      <Panel style={styles.gap}>
        <Text style={styles.passes}>
          {count} raid pass{count === 1 ? '' : 'es'}
        </Text>
        <PassProgress passes={count} wins={passes?.wins ?? 0} />
        <Text style={text.small}>
          Starting a raid uses one pass, whether or not the House falls. The House starts at {formatScore(raidTarget(1))} for one player and grows a little with each
          player who joins.
        </Text>
      </Panel>

      {count > 0 ? (
        <>
          <IdentityPanel hideReady reason="A raid is started with your Beacon identity, so players can see who opened it." />
          {at ? (
            <>
              <WorldMap center={at} zoom={16} pins={[{ id: 'raid', lat: at.lat, lng: at.lng, label: 'Raid', kind: 'raid' }]} style={{ height: 180 }} />
              <Text style={text.small}>The raid sits in the middle of your block-sized map square, never where you stand.</Text>
              <Button
                label={busy === 'start' ? 'Starting…' : 'START THE RAID'}
                sublabel="uses 1 raid pass"
                size="lg"
                disabled={!!busy || beacon.status !== 'ready'}
                onPress={start}
              />
            </>
          ) : (
            <Button label={busy === 'locate' ? 'Finding your spot…' : 'Find my spot'} size="lg" disabled={!!busy} onPress={locate} />
          )}
        </>
      ) : (
        <>
          <Text style={text.body}>No raid pass yet: every 3 runs you win earns one. Or join a raid someone near you started.</Text>
          <Button
            label={saved ? 'CONTINUE YOUR RUN' : 'PLAY A RUN'}
            size="lg"
            onPress={() => router.push({ pathname: '/run', params: { mode: saved ? 'continue' : 'new' } })}
          />
          <Button label="Raids near you" variant="secondary" onPress={() => router.push('/discover')} />
        </>
      )}
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 8 },
  passes: { color: colors.gold, fontSize: 22, fontWeight: '900' },
  message: { color: colors.text, fontSize: 14, textAlign: 'center' },
});
