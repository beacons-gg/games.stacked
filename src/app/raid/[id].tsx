/**
 * A raid (doc/raids.md): 20 minutes to beat the House together. Players
 * within reach play raid runs (one round, every hand counts, the raid's House
 * rule from the start) as often as they like; every score knocks the House
 * down live. Beat the target in time and everyone who played gets the same
 * card.
 */
import { readRaid, sendPendingRaidScores, subscribeRaid } from '@/beacon/raids';
import { HelpButton, HelpPart } from '@/components/help';
import { IdentityPanel } from '@/components/identity-panel';
import { WorldMap } from '@/components/world-map';
import { Badge, Screen, SectionLabel, text } from '@/components/layout';
import { RevealCard } from '@/components/pack';
import { PlayerTag } from '@/components/avatar';
import { UpgradeChip } from '@/components/upgrade-card';
import { Button, Panel } from '@/components/ui';
import { DEFAULT_GAME_DATA as data, getUpgrade } from '@/game';
import { useBeacon } from '@/hooks/use-beacon';
import { loadArea, saveArea } from '@/location/area';
import { getPosition } from '@/location/position';
import { useBlockedPlayers } from '@/storage/blocked';
import type { OwnedCard } from '@/storage/collection';
import { claimRaidReward, raidReward } from '@/storage/raids';
import { colors, formatScore, radius, textGlyphs, titleStyle } from '@/theme';
import { haptic } from '@/utils/haptics';
import { variantCardName } from '@/utils/names';
import { canJoin, distanceMeters, formatClock, formatDistance, PICKUP_RADIUS_M, RAID_PARTY_MAX, withinReach, type RaidView } from '@/world';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';


/** The reward card, face-down until tapped. */
function RewardReveal({ card }: { card: OwnedCard }) {
  return (
    <RevealCard
      card={card}
      width={120}
      below={(turned) => (
        <>
          <Text style={styles.rewardName}>{turned ? variantCardName(card.variant, card) : 'Tap to turn it over'}</Text>
          {turned ? <Text style={text.small}>Everyone in the raid got this same card. It’s in your collection.</Text> : null}
        </>
      )}
    />
  );
}

export default function RaidScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const beacon = useBeacon();
  const myDid = beacon.wallet?.account.did ?? null;
  const blocked = useBlockedPlayers();
  const [raid, setRaid] = useState<RaidView | null | 'gone' | 'offline'>(null);
  const [now, setNow] = useState(() => Date.now());
  const [near, setNear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [reward, setReward] = useState<OwnedCard | null>(null);
  /** Where the player last was (if they've shared it), to say how far the raid is. */
  const [you, setYou] = useState<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    loadArea().then((a) => a?.fromDevice && setYou({ lat: a.lat, lng: a.lng }));
  }, []);

  const wallet = beacon.wallet;
  /** Read the raid; a beaten raid's reward joins the collection (once) and shows once it's there. */
  const load = useCallback(async () => {
    try {
      const view = await readRaid(id);
      setRaid(view ?? 'gone');
      if (view?.beaten && myDid && view.party.some((p) => p.did === myDid)) {
        try {
          await claimRaidReward(view, myDid);
          setReward(raidReward(view));
        } catch {
          setMessage('Your reward couldn’t be saved on this phone. Open the raid again to try.');
        }
      }
    } catch {
      setRaid('offline');
    }
  }, [id, myDid]);
  // The live channel and timers below read the latest load without reconnecting when it changes.
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    beacon.probe();
  }, [beacon]);

  // While this screen is in view (not under a raid run): send any score still waiting, read the raid,
  // follow it live, and tick the countdown until scoring closes.
  const endsAt = typeof raid === 'object' && raid ? raid.endsAt : 0;
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      let stop: (() => void) | null = null;
      let debounce: ReturnType<typeof setTimeout> | undefined;
      (wallet ? sendPendingRaidScores(wallet, { raidId: id }).catch(() => null) : Promise.resolve(null)).then(() => {
        if (!cancelled) loadRef.current();
      });
      subscribeRaid(id, () => {
        clearTimeout(debounce);
        debounce = setTimeout(() => loadRef.current(), 200);
      })
        .then((s) => (cancelled ? s() : (stop = s)))
        .catch(() => {});
      return () => {
        cancelled = true;
        clearTimeout(debounce);
        stop?.();
      };
    }, [id, wallet]),
  );
  useFocusEffect(
    useCallback(() => {
      if (!endsAt || endsAt < Date.now()) return;
      const tick = setInterval(() => setNow(Date.now()), 1000);
      // Scoring closes: stop ticking and read the result.
      const end = setTimeout(() => {
        clearInterval(tick);
        setNow(Date.now());
        loadRef.current();
      }, endsAt - Date.now() + 1500);
      return () => {
        clearInterval(tick);
        clearTimeout(end);
      };
    }, [endsAt]),
  );

  if (raid === null || raid === 'gone' || raid === 'offline') {
    return (
      <Screen kicker="RAID" title={raid === 'gone' ? 'The raid is over' : 'Raid'}>
        <Text style={text.body}>
          {raid === null ? 'Opening the raid…' : raid === 'offline' ? 'Can’t reach the shared world right now.' : 'This raid has closed. Win runs to earn a raid pass and start your own.'}
        </Text>
      </Screen>
    );
  }

  const open = now < raid.endsAt;
  const house = getUpgrade(data, raid.houseRule);
  const inParty = !!myDid && raid.party.some((p) => p.did === myDid);
  const joinable = open && canJoin(raid, myDid);
  const left = Math.max(0, raid.target - raid.total);
  const pct = Math.min(1, raid.total / Math.max(1, raid.target));
  // Blocked players' hits are hidden (they still count), never your own.
  const hits = raid.hits.filter((h) => h.by === myDid || !blocked.includes(h.by));

  /** One tap: check you're near the raid (once per visit), then start a raid run. */
  const play = async () => {
    if (!near) {
      setBusy(true);
      setMessage(null);
      const r = await getPosition();
      setBusy(false);
      if (!r.ok) return setMessage(r.reason === 'denied' ? 'Location is off for STACKED, so it can’t tell you’re near the raid.' : r.message);
      await saveArea(r.position.lat, r.position.lng);
      setYou({ lat: r.position.lat, lng: r.position.lng });
      if (!withinReach(r.position, raid.location)) {
        haptic.fail();
        return setMessage(`You’re ${formatDistance(distanceMeters(r.position, raid.location))} away. Get within ${formatDistance(PICKUP_RADIUS_M)} to join.`);
      }
      setNear(true);
    }
    router.push({ pathname: '/run', params: { mode: 'new', raid: raid.id } });
  };

  const title = raid.beaten ? 'The House is broken' : open ? 'Break the House' : 'The House won';
  const away = you ? distanceMeters(you, raid.location) : null;
  return (
    <Screen kicker="RAID" title={title} right={<RaidHelp />}>
      {/* The House: time, the totals, and where it is. */}
      <Panel style={styles.gap}>
        <View style={styles.houseRow}>
          <Text style={[styles.clock, !open && { color: colors.textMute }]}>{open ? formatClock(raid.endsAt - now) : 'Over'}</Text>
          {open ? <Text style={styles.clockLabel}>left to play</Text> : null}
          <View style={{ flex: 1 }} />
          {away !== null ? <Badge label={`${formatDistance(away).toUpperCase()} AWAY`} tone={withinReach(you!, raid.location) ? 'win' : 'mute'} /> : null}
        </View>
        <View style={styles.houseRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>PARTY TOTAL</Text>
            <Text style={styles.total}>{formatScore(raid.total)}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.label}>THE HOUSE</Text>
            <Text style={styles.target}>{formatScore(raid.target)}</Text>
          </View>
        </View>
        <View style={styles.bar}>
          <View style={[styles.barFill, { width: `${pct * 100}%`, backgroundColor: raid.beaten ? colors.win : colors.gold }]} />
        </View>
        <Text style={text.small}>
          {raid.beaten
            ? `Beaten by a party of ${raid.beaten.party}.${open ? ' Score before time is up and you get the card too.' : ''}`
            : open
              ? `${formatScore(left)} to go.`
              : 'Time ran out before the House fell.'}
        </Text>
      </Panel>

      {open ? (
        <>
          <Button
            label={busy ? 'Checking where you are…' : inParty ? 'PLAY AGAIN' : 'JOIN THE RAID'}
            sublabel={!joinable ? 'the party is full' : `within ${formatDistance(PICKUP_RADIUS_M)} · one round · every hand counts`}
            size="lg"
            disabled={busy || beacon.status !== 'ready' || !joinable}
            onPress={play}
          />
          {message ? <Text style={styles.message}>{message}</Text> : null}
          <IdentityPanel hideReady reason="Raid scores are signed by your Beacon identity, so the party knows who hit the House." />
        </>
      ) : message ? (
        <Text style={styles.message}>{message}</Text>
      ) : null}

      {reward ? (
        <Panel style={styles.gap}>
          <SectionLabel>YOUR REWARD</SectionLabel>
          <RewardReveal card={reward} />
        </Panel>
      ) : null}

      {/* Party: who's in, and the latest hits. */}
      <SectionLabel right={`${raid.party.length} of ${RAID_PARTY_MAX}`}>PARTY</SectionLabel>
      <Panel style={styles.gap}>
        {raid.party.length === 0 ? (
          <Text style={text.small}>No hits yet. Be the first to play a raid run.</Text>
        ) : (
          raid.party.map((p) => (
            <View key={p.did} style={styles.member}>
              <View style={{ flex: 1 }}>
                <PlayerTag did={p.did} you={p.did === myDid} style={styles.memberName} />
              </View>
              {p.did === raid.starter ? <Badge label="STARTED IT" tone="mute" /> : null}
              <Text style={styles.memberScore}>
                {formatScore(p.total)} · {p.runs} run{p.runs === 1 ? '' : 's'}
              </Text>
            </View>
          ))
        )}
        {hits.length ? (
          <View style={styles.hits}>
            <Text style={styles.label}>LATEST HITS</Text>
            {hits
              .slice(-5)
              .reverse()
              .map((h) => (
                <View key={h.unique} style={styles.member}>
                  <View style={{ flex: 1 }}>
                    <PlayerTag did={h.by} you={h.by === myDid} size={16} style={text.small} />
                  </View>
                  <Text style={styles.hit}>−{formatScore(h.score)}</Text>
                </View>
              ))}
          </View>
        ) : null}
      </Panel>

      {/* House rule */}
      <SectionLabel>HOUSE RULE</SectionLabel>
      <Panel style={styles.houseRule}>
        <UpgradeChip upgrade={house} size={52} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.ruleName}>{house.name}</Text>
          <Text style={text.small}>{textGlyphs(house.description)} Every raider starts with it.</Text>
        </View>
      </Panel>

      <WorldMap
        center={raid.location}
        zoom={15}
        pins={[{ id: 'raid', lat: raid.location.lat, lng: raid.location.lng, label: 'Raid', kind: 'raid' }, ...(you ? [{ id: 'me', lat: you.lat, lng: you.lng, label: 'You', kind: 'me' as const }] : [])]}
        style={{ height: 180 }}
      />
    </Screen>
  );
}

function RaidHelp() {
  return (
    <HelpButton title="Raids">
      <HelpPart title="BREAK THE HOUSE">
        A raid is open for 20 minutes. Up to 6 players near it play short raid runs, as many as they like, and every hand knocks the House down. The House grows a little with
        each new player, but less than a player adds.
      </HelpPart>
      <HelpPart title="THE REWARD">Beat the House in time and everyone who played gets the same card, with the San Juan Islands back that only raids give.</HelpPart>
      <HelpPart title="WHERE IT IS">{`Play within ${formatDistance(PICKUP_RADIUS_M)} of the raid. It sits in the middle of a block-sized map square, never where someone stood.`}</HelpPart>
    </HelpButton>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  houseRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  clock: { color: colors.text, fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums'] },
  clockLabel: { color: colors.textMute, fontSize: 12, fontWeight: '700', marginBottom: 5 },
  hits: { gap: 6, marginTop: 4 },
  label: { color: colors.textMute, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  total: { color: colors.text, fontSize: 34, fontWeight: '900', fontVariant: ['tabular-nums'] },
  target: { color: colors.gold, fontSize: 24, fontWeight: '900', fontVariant: ['tabular-nums'] },
  bar: { height: 12, borderRadius: radius, backgroundColor: colors.bgDeep, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: radius },
  houseRule: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ruleName: { color: colors.text, fontSize: 18, ...titleStyle() },
  member: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  memberName: { color: colors.text, fontSize: 14, fontWeight: '800' },
  memberScore: { color: colors.textDim, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  hit: { color: colors.gold, fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
  message: { color: colors.text, fontSize: 14, textAlign: 'center' },
  rewardName: { color: colors.text, fontSize: 18, ...titleStyle() },
});
