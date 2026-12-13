/**
 * Start a raid (doc/raids.md): spend a raid pass to open a 20-minute raid at
 * the center of the player's map square. The pass is gone once the raid
 * starts, whether or not the House falls.
 */
import { startRaid } from '@/beacon/raids';
import { SessionExpiredError } from '@/beacon/trust';
import { useJoinWorld } from '@/components/join-world';
import { Ticket } from '@/components/deco';
import { HelpPart } from '@/components/help';
import { PassProgress, PassSlots, RaidHelp } from '@/components/raid-tile';
import { Badge, Badges, Screen, text } from '@/components/layout';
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
import { openTab } from '@/utils/navigation';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

export default function StartRaidScreen() {
  const beacon = useBeacon();
  const joinWorld = useJoinWorld();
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
    let cancelled = false;
    getPositionIfAllowed().then((p) => !cancelled && p && setSpot((s) => s ?? { lat: p.lat, lng: p.lng }));
    return () => {
      cancelled = true;
    };
  }, []);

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
    if (!spot) return;
    const wallet = await joinWorld('then start the raid');
    if (!wallet) return;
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
      right={
        <RaidHelp>
          <HelpPart title="THE PASS">{`Starting a raid uses one pass, whether or not the House falls. The House starts at ${formatScore(raidTarget(1))} for one player.`}</HelpPart>
        </RaidHelp>
      }
    >
      <Panel style={styles.gap}>
        <PassSlots passes={count} />
        <PassProgress passes={count} wins={passes?.wins ?? 0} />
      </Panel>
      <Badges>
        <Badge big tone="fact" icon="clock" label={`${MINUTES} min`} accessibilityLabel={`Open for ${MINUTES} minutes`} />
        <Badge big tone="fact" icon="party" label={`up to ${RAID_PARTY_MAX}`} accessibilityLabel={`Up to ${RAID_PARTY_MAX} players`} />
        <Badge big tone="fact" icon="rounds" label="1 round a run" />
      </Badges>

      {count > 0 ? (
        <>
          {at ? (
            <>
              <WorldMap center={at} zoom={16} pins={[{ id: 'raid', lat: at.lat, lng: at.lng, label: 'HERE', kind: 'raid' }]} style={{ height: 180 }} />
              <Ticket
                big
                label={busy === 'start' ? 'STARTING…' : 'START THE RAID'}
                stub="−1"
                accessibilityLabel={busy === 'start' ? 'Starting the raid' : 'Start the raid: uses 1 raid pass'}
                disabled={!!busy}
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
          <Button label="Raids near you" variant="secondary" onPress={() => openTab('/discover')} />
        </>
      )}
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </Screen>
  );
}

const MINUTES = RAID_OPEN_SEC / 60;

const styles = StyleSheet.create({
  gap: { gap: 10 },
  message: { color: colors.text, fontSize: 14, textAlign: 'center' },
});
