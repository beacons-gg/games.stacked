/**
 * The World, on a map: the community challenges and the card caches around
 * you. Location is asked for only here, only when you tap for it, and only
 * while you use the app. Without it the map opens on the challenge's home.
 */
import { discoverRaids, type NearbyRaid } from '@/beacon/raids';
import { PlayingCardView } from '@/components/playing-card';
import { Badge, Screen, SectionLabel, text, Tile } from '@/components/layout';
import { Button, Panel } from '@/components/ui';
import { WorldMap, type MapPin } from '@/components/world-map';
import { entryKey, ownedKeys } from '@/collection/deck';
import { cardFromId, cardId, cardLabel, DEFAULT_GAME_DATA as data } from '@/game';
import { loadAllCards } from '@/storage/collection';
import { useBeacon } from '@/hooks/use-beacon';
import { useNearbyCaches, useNearbyStacks } from '@/hooks/use-nearby';
import { loadArea, saveArea, type Area } from '@/location/area';
import { getPosition } from '@/location/position';
import { colors, textGlyphs } from '@/theme';
import { CHALLENGES, DISCOVER_RADIUS_M, challengePhase, featuredChallenge, formatDistance, formatDuration, distanceMeters, RAID_PARTY_MAX, raidMinutesLeft, type CardItemBirth } from '@/world';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

const cardOf = (c: CardItemBirth) => cardFromId(cardId(c.rank, c.suit), c.variant)!;

export default function Discover() {
  const beacon = useBeacon();
  const myDid = beacon.wallet?.account.did ?? null;
  const featured = featuredChallenge();
  const [area, setArea] = useState<Area | null>(null);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    beacon.probe();
    loadArea().then((a) => setArea(a ?? { lat: featured.home.lat, lng: featured.home.lng, fromDevice: false }));
  }, [beacon, featured.home.lat, featured.home.lng]);

  const { caches, state, refresh } = useNearbyCaches(area, myDid);
  const stacks = useNearbyStacks(area, myDid);
  const [mine, setMine] = useState<Set<string>>(new Set());
  const newIn = (s: { cards: { card: CardItemBirth }[] }) => s.cards.filter((c) => !mine.has(entryKey(cardOf(c.card).id, c.card.variant, c.card.back))).length;
  const refreshStacks = stacks.refresh;
  // Raids still taking scores near you (doc/raids.md).
  const [raids, setRaids] = useState<NearbyRaid[]>([]);
  const [clockNow, setClockNow] = useState(() => Date.now());
  useFocusEffect(
    useCallback(() => {
      if (!area) return;
      let cancelled = false;
      discoverRaids(area)
        .then((r) => !cancelled && setRaids(r))
        .catch(() => {});
      setClockNow(Date.now());
      return () => {
        cancelled = true;
      };
    }, [area]),
  );
  // Coming back from a cache you claimed, or a stack you dropped in or won from: show it.
  useFocusEffect(
    useCallback(() => {
      refresh();
      refreshStacks();
      loadAllCards().then((cards) => setMine(ownedKeys(data, cards)));
    }, [refresh, refreshStacks]),
  );

  const locate = async () => {
    setLocating(true);
    setNote(null);
    const r = await getPosition();
    setLocating(false);
    if (!r.ok) return setNote(r.reason === 'denied' ? 'Location is off for STACKED. You can still browse the map.' : r.message);
    await saveArea(r.position.lat, r.position.lng);
    setArea({ lat: r.position.lat, lng: r.position.lng, fromDevice: true });
  };

  const pins = useMemo<MapPin[]>(
    () => [
      ...CHALLENGES.map((c) => ({ id: `challenge:${c.id}`, lat: c.home.lat, lng: c.home.lng, label: `♛ ${c.title}`, kind: 'challenge' as const, dim: c !== featured })),
      ...caches.map((c) => ({
        id: `cache:${c.id}`,
        lat: c.location.lat,
        lng: c.location.lng,
        // Short pins (the card) so neighbouring caches don't cover each other; the list has the names.
        label: c.card ? textGlyphs(cardLabel(cardOf(c.card))) : c.name,
        kind: 'cache' as const,
        dim: !!c.mine || c.left === 0,
      })),
      ...stacks.stacks.map((j) => ({ id: `stack:${j.id}`, lat: j.location.lat, lng: j.location.lng, label: `Stack · ${j.cards.length}`, kind: 'stack' as const })),
      ...raids.map((r) => ({ id: `raid:${r.id}`, lat: r.location.lat, lng: r.location.lng, label: `Raid · ${r.party.length}/${RAID_PARTY_MAX}`, kind: 'raid' as const })),
      ...(area?.fromDevice ? [{ id: 'me', lat: area.lat, lng: area.lng, label: 'You', kind: 'me' as const }] : []),
    ],
    [caches, stacks.stacks, raids, area, featured],
  );

  const openPin = (id: string) => {
    if (id.startsWith('challenge:')) router.push({ pathname: '/challenge/[id]', params: { id: id.slice(10) } });
    else if (id.startsWith('cache:')) router.push({ pathname: '/cache/[id]', params: { id: id.slice(6) } });
    else if (id.startsWith('stack:')) router.push({ pathname: '/stack/[id]', params: { id: id.slice('stack:'.length) } });
    else if (id.startsWith('raid:')) router.push({ pathname: '/raid/[id]', params: { id: id.slice('raid:'.length) } });
  };

  return (
    <Screen
      kicker="THE WORLD"
      title="Discover"
      intro="What’s around you: stacks of cards other players dropped, and card caches to claim. Below them, community challenges you can join from anywhere."
    >

          {area ? <WorldMap key={`${area.lat},${area.lng}`} center={area} zoom={area.fromDevice ? 14 : 13} pins={pins} onPinPress={openPin} /> : null}

          <Button
            label={locating ? 'Finding you…' : area?.fromDevice ? 'Update my location' : 'Show what’s near me'}
            variant="secondary"
            disabled={locating}
            onPress={locate}
          />
          {note ? <Text style={text.bad}>{note}</Text> : null}
          {!area?.fromDevice ? (
            <Text style={text.small}>Showing around {featured.home.name}. Your location stays on this phone; Beacon only sees which map area you look at.</Text>
          ) : null}

          {raids.length ? (
            <>
              <SectionLabel right={`${raids.length} open`}>RAIDS NEAR YOU</SectionLabel>
              {raids.map((r) => (
                <Tile
                  key={r.id}
                  title={r.beaten ? 'The House is broken' : 'Break the House'}
                  detail={`${formatDistance(r.distance)} away · ${r.party.length} of ${RAID_PARTY_MAX} players · ${raidMinutesLeft(r.endsAt - clockNow)} left`}
                  badge={<Badge label={r.beaten ? 'BEATEN' : `${Math.round((r.total / Math.max(1, r.target)) * 100)}%`} tone={r.beaten ? 'win' : 'gold'} />}
                  onPress={() => router.push({ pathname: '/raid/[id]', params: { id: r.id } })}
                />
              ))}
            </>
          ) : null}

          <SectionLabel right={stacks.stacks.length ? `${stacks.stacks.length} within ${formatDistance(DISCOVER_RADIUS_M)}` : undefined}>STACKS NEAR YOU</SectionLabel>
          <Panel style={styles.gap}>
            {stacks.state === 'offline' ? (
              <Text style={text.small}>Can’t reach the shared world right now.</Text>
            ) : stacks.state !== 'ready' ? (
              <Text style={text.small}>Looking…</Text>
            ) : stacks.stacks.length === 0 ? (
              <Text style={text.small}>No stacks near here yet. Drop a spare card to start one.</Text>
            ) : (
              stacks.stacks.map((j) => (
                <Pressable
                  key={j.id}
                  style={({ pressed }) => [styles.cacheRow, pressed && { opacity: 0.7 }]}
                  onPress={() => router.push({ pathname: '/stack/[id]', params: { id: j.id } })}
                  accessibilityRole="button"
                  accessibilityLabel={`Card stack with ${j.cards.length} cards`}
                >
                  <View style={styles.stackFan}>
                    {j.cards.slice(0, 3).map((c, i) => (
                      <View key={c.unique} style={{ position: i ? 'absolute' : 'relative', left: i * 8, top: i * -3 }}>
                        <PlayingCardView card={cardOf(c.card)} width={34} />
                      </View>
                    ))}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cacheName}>
                      {j.cards.length} card{j.cards.length === 1 ? '' : 's'} to win
                    </Text>
                    <Text style={text.small}>
                      ~{formatDistance(j.distance)}
                      {area?.fromDevice ? ' away' : ''}
                      {j.playing ? ` · ${j.playing} playing now` : ''}
                    </Text>
                    {newIn(j) ? <Text style={styles.newCount}>{newIn(j)} new to you</Text> : null}
                  </View>
                  <Text style={styles.chevron}>›</Text>
                </Pressable>
              ))
            )}
          </Panel>
          <Tile title="Drop a card" detail="Leave a spare in a stack near you for someone else to win" onPress={() => router.push('/drop')} />

          <SectionLabel right={caches.length ? `${caches.length} within ${formatDistance(DISCOVER_RADIUS_M)}` : undefined}>CACHES NEAR YOU</SectionLabel>
          <Panel style={styles.gap}>
            {state === 'offline' ? (
              <Text style={text.small}>Can’t reach the shared world right now.</Text>
            ) : state !== 'ready' ? (
              <Text style={text.small}>Looking…</Text>
            ) : caches.length === 0 ? (
              <Text style={text.small}>
                {area?.fromDevice
                  ? `No caches within ${formatDistance(DISCOVER_RADIUS_M)} of you yet. More are being placed.`
                  : 'Tap “Show what’s near me” to find the caches around you.'}
              </Text>
            ) : (
              caches.map((c) => (
                <Pressable
                  key={c.id}
                  style={({ pressed }) => [styles.cacheRow, pressed && { opacity: 0.7 }]}
                  onPress={() => router.push({ pathname: '/cache/[id]', params: { id: c.id } })}
                  accessibilityRole="button"
                  accessibilityLabel={`${c.name} card cache`}
                >
                  {c.card ? <PlayingCardView card={cardOf(c.card)} width={40} dimmed={!c.mine && c.left === 0} /> : null}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cacheName}>{c.name}</Text>
                    <Text style={c.mine ? styles.mine : text.small}>
                      ~{formatDistance(distanceMeters(area!, c.location))}
                      {area?.fromDevice ? ' away' : ` from ${featured.home.name.split(',')[0]}`} ·{' '}
                      {c.mine ? '★ yours' : c.left === 0 ? 'empty' : `${c.left} of ${c.supply} left`}
                    </Text>
                  </View>
                  <Text style={styles.chevron}>›</Text>
                </Pressable>
              ))
            )}
          </Panel>

          <SectionLabel>COMMUNITY CHALLENGES</SectionLabel>
          <View style={styles.gap}>
            {CHALLENGES.map((c) => {
              const phase = challengePhase(c, null);
              const status =
                phase.kind === 'upcoming' ? `opens in ${formatDuration(phase.startsInMs)}` : phase.kind === 'ended' ? 'ended' : `${formatDuration(phase.endsInMs)} left`;
              return (
                <Tile
                  key={c.id}
                  title={c.title}
                  detail={`${c.tagline} Join from anywhere.`}
                  badge={<Badge label={status.toUpperCase()} tone={phase.kind === 'open' ? 'gold' : 'mute'} />}
                  onPress={() => router.push({ pathname: '/challenge/[id]', params: { id: c.id } })}
                />
              );
            })}
          </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  cacheRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 },
  cacheName: { color: colors.text, fontSize: 15, fontWeight: '800' },
  mine: { color: colors.win, fontSize: 12, fontWeight: '700' },
  chevron: { color: colors.gold, fontSize: 24, fontWeight: '300' },
  newCount: { color: colors.gold, fontSize: 12, fontWeight: '800' },
  stackFan: { width: 56, height: 52, justifyContent: 'center' },
});
