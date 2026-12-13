/**
 * The World around you: a map you can pan and zoom, and everything it finds
 * (raids, stacks of cards players dropped, card caches) in one list, nearest
 * first, then the community challenges you can join from anywhere.
 *
 * Location is asked for only here, only when you tap for it, and only while
 * you use the app. When you pan the map, Discover looks again around where
 * it settles, so an empty neighbourhood is never the end of the search;
 * distances stay from you when it knows where you are.
 */
import type { NearbyStack } from '@/beacon/stacks';
import { entryKey, ownedKeys } from '@/collection/deck';
import { ChipRow, type ChipOption } from '@/components/chips';
import { HelpButton, HelpPart } from '@/components/help';
import { Screen, SectionLabel, text } from '@/components/layout';
import { CacheCard, RaidCard, StackCard } from '@/components/nearby-cards';
import { RaidTile } from '@/components/raid-tile';
import { Button } from '@/components/ui';
import { ChallengeCard } from '@/components/world-card';
import { mePin, WorldMap, type MapPin } from '@/components/world-map';
import { DEFAULT_GAME_DATA as data, cardLabel } from '@/game';
import { useBeacon } from '@/hooks/use-beacon';
import { useNearbyCaches, useNearbyRaids, useNearbyStacks } from '@/hooks/use-nearby';
import { usePlayerPosition } from '@/hooks/use-player-position';
import { loadArea } from '@/location/area';
import { getPosition } from '@/location/position';
import { loadAllCards } from '@/storage/collection';
import { colors, textGlyphs } from '@/theme';
import {
  CHALLENGES,
  challengePhase,
  DISCOVER_RADIUS_M,
  distanceMeters,
  featuredChallenge,
  formatDistance,
  movedFar,
  nearbyFeed,
  playingCardOf,
  RAID_OPEN_SEC,
  RAID_PARTY_MAX,
  type NearbyKind,
} from '@/world';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

type Point = { lat: number; lng: number };
/** How long the map rests before Discover looks around where it settled. */
const SETTLE_MS = 400;

const LABELS: Record<NearbyKind, string> = { raid: 'Raids', stack: 'Stacks', cache: 'Caches' };

/**
 * The World tab, mounted only while it's shown: its live rooms and the map
 * stop when you leave it, and it starts again from your area when you return.
 */
export default function WorldTab() {
  return useIsFocused() ? <Discover /> : null;
}

function Discover() {
  const beacon = useBeacon();
  const myDid = beacon.wallet?.account.did ?? null;
  const featured = featuredChallenge();
  /** Where the player is, once they've shared it. */
  const { you, remember } = usePlayerPosition();
  /** Where the last search looked: the player, the map's centre after a pan, or the featured challenge's home. */
  const [searchAt, setSearchAt] = useState<Point | null>(null);
  /** Where the map opens; a new value (with a new key) recentres it. */
  const [mapView, setMapView] = useState<{ center: Point; key: number } | null>(null);
  const [filter, setFilter] = useState<'all' | NearbyKind>('all');
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    beacon.probe();
  }, [beacon]);
  // Where to look first, once: a later pan or ◎ is the player's choice, never undone here.
  useEffect(() => {
    loadArea().then((a) => {
      const at = a ?? featured.home;
      setSearchAt({ lat: at.lat, lng: at.lng });
      setMapView({ center: { lat: at.lat, lng: at.lng }, key: 0 });
    });
  }, [featured.home]);

  const caches = useNearbyCaches(searchAt, myDid);
  const stacks = useNearbyStacks(searchAt, myDid);
  const raids = useNearbyRaids(searchAt);
  // The hooks search when the point changes and when the screen comes back into view.
  useFocusEffect(
    useCallback(() => {
      loadAllCards().then((cards) => setMine(ownedKeys(data, cards)));
      // Raid countdowns stay true while the list is open.
      setNow(Date.now());
      const tick = setInterval(() => setNow(Date.now()), 30_000);
      return () => clearInterval(tick);
    }, []),
  );

  // The map settled after a pan: look again there once it's far enough from the last search.
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(settle.current), []);
  const onMoved = useCallback((center: Point) => {
    clearTimeout(settle.current);
    settle.current = setTimeout(() => setSearchAt((at) => (at && movedFar(at, center) ? center : at)), SETTLE_MS);
  }, []);

  const locate = async () => {
    setLocating(true);
    setNote(null);
    const r = await getPosition();
    setLocating(false);
    if (!r.ok) return setNote(r.reason === 'denied' ? 'Location is off for STACKED. You can still pan the map to look around.' : r.message);
    const at = { lat: r.position.lat, lng: r.position.lng };
    await remember(at);
    setSearchAt(at);
    setMapView((v) => ({ center: at, key: (v?.key ?? 0) + 1 }));
  };

  // Distances from the player when we know where they are, else from where the search looked.
  const from = you ?? searchAt;
  // A raid whose time ran out while the list was open is gone from it. Keyed by the ended raids, so the
  // 30-second tick rebuilds the list (and the map's pins) only when one actually ends.
  const ended = raids.raids.filter((r) => r.endsAt <= now).map((r) => r.id).join(',');
  const feed = useMemo(() => {
    if (!from) return [];
    const gone = new Set(ended.split(','));
    const near = <T extends { location: Point }>(list: T[]) => list.map((x) => ({ ...x, distance: distanceMeters(from, x.location) }));
    return nearbyFeed(near(raids.raids.filter((r) => !gone.has(r.id))), near(stacks.stacks), near(caches.caches));
  }, [from, raids.raids, stacks.stacks, caches.caches, ended]);

  const counts = { raid: 0, stack: 0, cache: 0 };
  for (const e of feed) counts[e.kind] += 1;
  const filters: ChipOption<'all' | NearbyKind>[] = [
    { id: 'all', label: 'All', count: feed.length },
    ...(['raid', 'stack', 'cache'] as const).filter((k) => counts[k]).map((k) => ({ id: k, label: LABELS[k], count: counts[k] })),
  ];
  // A kind that's no longer around shows everything.
  const shownFilter = filters.some((f) => f.id === filter) ? filter : 'all';
  const shown = shownFilter === 'all' ? feed : feed.filter((e) => e.kind === shownFilter);
  const newIn = (cards: NearbyStack['cards']) => cards.filter((c) => !mine.has(entryKey(playingCardOf(c.card).id, c.card.variant, c.card.back))).length;

  const pins = useMemo<MapPin[]>(
    () => [
      ...feed.map((e): MapPin => {
        if (e.kind === 'raid') return { id: `raid:${e.item.id}`, lat: e.item.location.lat, lng: e.item.location.lng, label: `Raid · ${e.item.party.length}/${RAID_PARTY_MAX}`, kind: 'raid' };
        if (e.kind === 'stack') return { id: `stack:${e.item.id}`, lat: e.item.location.lat, lng: e.item.location.lng, label: `Stack · ${e.item.cards.length}`, kind: 'stack' };
        const c = e.item;
        // Short pins (the card) so neighbouring caches don't cover each other; the list has the names.
        return { id: `cache:${c.id}`, lat: c.location.lat, lng: c.location.lng, label: c.card ? textGlyphs(cardLabel(playingCardOf(c.card))) : c.name, kind: 'cache', dim: !!c.mine || c.left === 0 };
      }),
      ...mePin(you),
    ],
    [feed, you],
  );

  const openPin = useCallback((id: string) => {
    const [kind, ...rest] = id.split(':');
    const key = rest.join(':');
    if (kind === 'cache') router.push({ pathname: '/cache/[id]', params: { id: key } });
    else if (kind === 'stack') router.push({ pathname: '/stack/[id]', params: { id: key } });
    else if (kind === 'raid') router.push({ pathname: '/raid/[id]', params: { id: key } });
  }, []);

  const looking = [caches.state, stacks.state, raids.state];
  const offline = looking.every((s) => s === 'offline');
  const loading = !feed.length && looking.some((s) => s === 'loading' || s === 'idle');
  const awayFromYou = !!you && !!searchAt && movedFar(you, searchAt);
  const searchingHome = !you && !!searchAt && distanceMeters(searchAt, featured.home) < 1;
  const where = !you
    ? searchingHome
      ? `Around ${featured.home.name}. Tap ◎ to look near you.`
      : 'Around the map’s centre. Tap ◎ to look near you.'
    : awayFromYou
      ? 'Around the map’s centre · distances from you'
      : `Within ${formatDistance(DISCOVER_RADIUS_M)} of you, nearest first`;

  return (
    <Screen tab kicker="THE WORLD" title="Discover" right={<DiscoverHelp />}>
      {mapView ? (
        <View>
          <WorldMap key={mapView.key} center={mapView.center} zoom={you ? 13 : 12} pins={pins} onPinPress={openPin} onMoved={onMoved} style={styles.map} />
          <Pressable
            onPress={locate}
            disabled={locating}
            accessibilityRole="button"
            accessibilityLabel={you ? 'Back to where I am' : 'Show what’s near me'}
            hitSlop={6}
            style={({ pressed }) => [styles.locate, (pressed || locating) && { opacity: 0.6 }]}
          >
            <Text style={styles.locateIcon}>{locating ? '…' : '◎'}</Text>
          </Pressable>
        </View>
      ) : null}
      <Text style={text.small}>{where}</Text>
      {note ? <Text style={text.bad}>{note}</Text> : null}

      {feed.length > 1 && filters.length > 2 ? <ChipRow label="Show" options={filters} value={shownFilter} onChange={setFilter} /> : null}

      {offline ? (
        <Text style={text.small}>Can’t reach the shared world right now.</Text>
      ) : loading ? (
        <Text style={text.small}>Looking…</Text>
      ) : !feed.length ? (
        <Text style={text.small}>Nothing within {formatDistance(DISCOVER_RADIUS_M)} of here yet. Pan the map to look somewhere else, or start something:</Text>
      ) : (
        <View style={styles.list}>
          {shown.map((e) =>
            e.kind === 'raid' ? (
              <RaidCard key={`raid:${e.item.id}`} raid={e.item} distance={e.distance} away={!!you} now={now} />
            ) : e.kind === 'stack' ? (
              <StackCard key={`stack:${e.item.id}`} stack={e.item} distance={e.distance} away={!!you} newCards={newIn(e.item.cards)} />
            ) : (
              <CacheCard key={`cache:${e.item.id}`} cache={e.item} distance={e.distance} away={!!you} />
            ),
          )}
        </View>
      )}

      <View style={styles.actions}>
        <Button label="Drop a card" variant="secondary" style={styles.action} onPress={() => router.push('/drop')} />
        <Button label="Start a raid" variant="secondary" style={styles.action} onPress={() => router.push('/raid/start')} />
      </View>
      <RaidTile />

      <SectionLabel right="join from anywhere">COMMUNITY CHALLENGES</SectionLabel>
      <View style={styles.list}>
        {CHALLENGES.map((c) => {
          // Only an open challenge follows its room live; the rest are as defined.
          return <ChallengeCard key={c.id} def={c} live={challengePhase(c, null).kind === 'open'} />;
        })}
      </View>
    </Screen>
  );
}

function DiscoverHelp() {
  return (
    <HelpButton title="Discover">
      <HelpPart title="RAIDS">{`A raid is open for ${RAID_OPEN_SEC / 60} minutes. Up to ${RAID_PARTY_MAX} players near it play short runs together to break the House; beat it and everyone who played gets the same card.`}</HelpPart>
      <HelpPart title="CARD STACKS">Spare cards players dropped. Clear a short run near the stack to win one: first come, first served.</HelpPart>
      <HelpPart title="CARD CACHES">A card left at a place: claim yours when you’re there, or with the code posted at the spot.</HelpPart>
      <HelpPart title="LOOKING AROUND">Pan the map and Discover looks around where you stop, so you can find things a drive away. Tap ◎ to come back to where you are.</HelpPart>
      <HelpPart title="YOUR LOCATION">It stays on this phone, and is only asked for when you tap ◎. Beacon only sees which map area you look at.</HelpPart>
    </HelpButton>
  );
}

const styles = StyleSheet.create({
  map: { height: 240 },
  locate: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.bgDeep,
    borderWidth: 1,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locateIcon: { color: colors.gold, fontSize: 20, fontWeight: '900', lineHeight: 24 },
  list: { gap: 10 },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
});
