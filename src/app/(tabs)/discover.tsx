/**
 * The World around you: a map you can pan and zoom, then a section for each
 * thing to do in it: Street Deal, raids, stacks of cards players dropped,
 * card caches (when there are any), and the community challenges you can
 * join from anywhere. Each section shows what's around, nearest first.
 *
 * Location is asked for only here, only when you tap for it, and only while
 * you use the app. When you pan the map, the World looks again around where
 * it settles, so an empty neighbourhood is never the end of the search;
 * distances stay from you when it knows where you are.
 */
import type { NearbyStack } from '@/beacon/stacks';
import { entryKey, ownedKeys } from '@/collection/deck';
import { LocateButton, SectionAction, Ticket } from '@/components/deco';
import { DecoIcon } from '@/components/deco-icons';
import { HelpButton, HelpPart } from '@/components/help';
import { Screen, SectionLabel, text } from '@/components/layout';
import { CacheCard, StackCard } from '@/components/nearby-cards';
import { RaidOnClock, RaidTile, RaidWon } from '@/components/raid-tile';
import { StreetTile } from '@/components/street-tile';
import { ChallengeCard } from '@/components/world-card';
import { mePin, WorldMap, type MapPin } from '@/components/world-map';
import { DEFAULT_GAME_DATA as data, cardLabel } from '@/game';
import { useBeacon } from '@/hooks/use-beacon';
import { useNearbyCaches, useNearbyRaids, useNearbyStacks } from '@/hooks/use-nearby';
import { usePlayerPosition } from '@/hooks/use-player-position';
import { loadArea } from '@/location/area';
import { getPosition } from '@/location/position';
import { loadAllCards } from '@/storage/collection';
import { useRaidPasses } from '@/storage/raids';
import { colors, textGlyphs } from '@/theme';
import { plural } from '@/utils/names';
import { useFormatDistance } from '@/hooks/use-units';
import {
  CHALLENGES,
  challengePhase,
  DISCOVER_RADIUS_M,
  distanceMeters,
  featuredChallenge,
  movedFar,
  playingCardOf,
  RAID_OPEN_SEC,
  RAID_PARTY_MAX,
  WINS_PER_PASS,
} from '@/world';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

type Point = { lat: number; lng: number };
/** How long the map rests before the World looks around where it settled. */
const SETTLE_MS = 400;
/** How many of each kind show before "more". */
const NEAREST = 3;

/** How long the World stays after you leave it: through the tab switch's fade. */
const LEAVE_MS = 300;

/**
 * The World tab, mounted only while it's shown: its live rooms and the map
 * stop when you leave it, and it starts again from your area when you return.
 */
export default function WorldTab() {
  const focused = useIsFocused();
  const [was, setWas] = useState(focused);
  const [leaving, setLeaving] = useState(false);
  if (was !== focused) {
    setWas(focused);
    setLeaving(!focused);
  }
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setLeaving(false), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);
  return focused || leaving ? <World /> : null;
}

function World() {
  const formatDistance = useFormatDistance();
  const beacon = useBeacon();
  const myDid = beacon.wallet?.account.did ?? null;
  const featured = featuredChallenge();
  const raidState = useRaidPasses();
  const passes = raidState?.passes ?? 0;
  /** Where the player is, once they've shared it. */
  const { you, remember } = usePlayerPosition();
  /** Where the last search looked: the player, the map's centre after a pan, or the featured challenge's home. */
  const [searchAt, setSearchAt] = useState<Point | null>(null);
  /** Where the map opens; a new value (with a new key) recentres it. */
  const [mapView, setMapView] = useState<{ center: Point; key: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [mine, setMine] = useState<Set<string>>(new Set());
  const caches = useNearbyCaches(searchAt, myDid);
  const stacks = useNearbyStacks(searchAt, myDid);
  const raids = useNearbyRaids(searchAt);

  useEffect(() => {
    beacon.probe();
  }, [beacon]);
  // Where to look first, once: a later pan or the cross hairs are the player's choice, never undone here.
  useEffect(() => {
    loadArea().then((a) => {
      const at = a ?? featured.home;
      setSearchAt({ lat: at.lat, lng: at.lng });
      setMapView({ center: { lat: at.lat, lng: at.lng }, key: 0 });
    });
  }, [featured.home]);

  // The hooks search when the point changes and when the screen comes back into view.
  useFocusEffect(
    useCallback(() => {
      loadAllCards().then((cards) => setMine(ownedKeys(data, cards)));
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
  const away = !!you;
  const joined = raidState?.joined;
  const near = useMemo(() => {
    const nearest = <T extends { location: Point }>(list: T[]) =>
      from ? list.map((x) => ({ ...x, distance: distanceMeters(from, x.location) })).sort((a, b) => a.distance - b.distance) : [];
    // Raids you're in come first.
    const raidsNear = nearest(raids.raids).sort((a, b) => Number(!!joined?.[b.id]) - Number(!!joined?.[a.id]));
    return { raids: raidsNear, listed: raidsNear.map((r) => r.id), stacks: nearest(stacks.stacks), caches: nearest(caches.caches) };
  }, [from, joined, raids.raids, stacks.stacks, caches.caches]);
  const newIn = (cards: NearbyStack['cards']) => cards.filter((c) => !mine.has(entryKey(playingCardOf(c.card).id, c.card.variant, c.card.back))).length;

  const pins = useMemo<MapPin[]>(
    () => [
      ...near.raids.map((r): MapPin => ({ id: `raid:${r.id}`, lat: r.location.lat, lng: r.location.lng, label: `Raid · ${r.party.length}/${RAID_PARTY_MAX}`, kind: 'raid' })),
      ...near.stacks.map((s): MapPin => ({ id: `stack:${s.id}`, lat: s.location.lat, lng: s.location.lng, label: `Stack · ${s.cards.length}`, kind: 'stack' })),
      // Short pins (the card) so neighbouring caches don't cover each other; the list has the names.
      ...near.caches.map(
        (c): MapPin => ({ id: `cache:${c.id}`, lat: c.location.lat, lng: c.location.lng, label: c.card ? textGlyphs(cardLabel(playingCardOf(c.card))) : c.name, kind: 'cache', dim: !!c.mine || c.left === 0 }),
      ),
      ...mePin(you),
    ],
    [near, you],
  );

  const openPin = useCallback((id: string) => {
    const [kind, ...rest] = id.split(':');
    const key = rest.join(':');
    if (kind === 'cache') router.push({ pathname: '/cache/[id]', params: { id: key } });
    else if (kind === 'stack') router.push({ pathname: '/stack/[id]', params: { id: key } });
    else if (kind === 'raid') router.push({ pathname: '/raid/[id]', params: { id: key } });
  }, []);

  const offline = [caches.state, stacks.state, raids.state].every((s) => s === 'offline');
  const awayFromYou = !!you && !!searchAt && movedFar(you, searchAt);
  const searchingHome = !you && !!searchAt && distanceMeters(searchAt, featured.home) < 1;
  const around = you && !awayFromYou ? 'NEAR YOU' : searchingHome ? `AROUND ${featured.home.name.split(',')[0].toUpperCase()}` : 'AROUND THE MAP’S CENTRE';
  // Stacks with none around say so in a word, once their search is done.
  const noStacks = near.stacks.length || stacks.state === 'offline' ? null : stacks.state === 'ready' ? `None within ${formatDistance(DISCOVER_RADIUS_M)} of here yet.` : 'Looking…';
  // "More" folds again when the search moves.
  const at = searchAt ? `${searchAt.lat},${searchAt.lng}` : '';

  return (
    <Screen tab title="The World" kicker={around} right={<WorldHelp />}>
      {mapView ? (
        <View>
          <WorldMap key={mapView.key} center={mapView.center} zoom={you ? 13 : 12} pins={pins} onPinPress={openPin} onMoved={onMoved} style={styles.map} />
          <View pointerEvents="none" style={styles.compass}>
            <DecoIcon name="world" size={46} color={colors.gold} />
          </View>
          <LocateButton label={you ? 'Back to where I am' : 'Show what’s near me'} onPress={locate} disabled={locating} style={styles.locate} />
        </View>
      ) : null}
      {note ? <Text style={text.bad}>{note}</Text> : null}
      {offline ? <Text style={text.small}>Can’t reach the shared world right now.</Text> : null}

      <StreetTile section />

      <SectionLabel
        icon="raid"
        right={passes ? <Ticket label="START" stub={passes} accessibilityLabel={`Start a raid: ${plural(passes, 'pass', 'passes')}`} onPress={() => router.push('/raid/start')} /> : null}
      >
        RAIDS
      </SectionLabel>
      <RaidWon />
      <RaidTile listed={near.listed} />
      <Nearest key={`raids:${at}`} items={near.raids} render={(r) => <RaidOnClock key={r.id} raid={r} away={away} party />} />

      <SectionLabel icon="stack" right={<SectionAction icon="share" label="Leave a card" onPress={() => router.push('/drop')} />}>
        CARD STACKS
      </SectionLabel>
      <Nearest key={`stacks:${at}`} items={near.stacks} render={(s) => <StackCard key={s.id} stack={s} distance={s.distance} away={away} newCards={newIn(s.cards)} />} />
      {noStacks ? <Text style={text.small}>{noStacks}</Text> : null}

      {near.caches.length ? (
        <>
          <SectionLabel icon="cache" right={`${near.caches.length} near`}>
            CACHES
          </SectionLabel>
          <Nearest key={`caches:${at}`} items={near.caches} render={(c) => <CacheCard key={c.id} cache={c} distance={c.distance} away={away} />} />
        </>
      ) : null}

      <SectionLabel icon="flag" right="anywhere">
        CHALLENGES
      </SectionLabel>
      {CHALLENGES.map((c) => (
        // Only an open challenge follows its room live; the rest are as defined.
        <ChallengeCard key={c.id} def={c} live={challengePhase(c, null).kind === 'open'} />
      ))}
    </Screen>
  );
}

/** The nearest few of a section, and the rest a tap away. */
function Nearest<T>({ items, render }: { items: T[]; render: (item: T) => ReactNode }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, NEAREST);
  return (
    <>
      {shown.map(render)}
      {items.length > shown.length ? (
        <Pressable onPress={() => setAll(true)} accessibilityRole="button" hitSlop={10} style={styles.more}>
          <Text style={[text.small, text.link]}>{items.length - shown.length} more</Text>
        </Pressable>
      ) : null}
    </>
  );
}

function WorldHelp() {
  return (
    <HelpButton title="The World">
      <HelpPart title="RAIDS">{`A raid is open for ${RAID_OPEN_SEC / 60} minutes. Up to ${RAID_PARTY_MAX} players near it play short runs together to break the House; beat it and everyone who played gets the same card. A raid pass starts one: every ${WINS_PER_PASS} won Arcade or challenge runs earn a pass.`}</HelpPart>
      <HelpPart title="CARD STACKS">Spare cards players left. Clear a short run near the stack to win one: first come, first served.</HelpPart>
      <HelpPart title="CARD CACHES">A card left at a place: claim yours when you’re there, or with the code posted at the spot.</HelpPart>
      <HelpPart title="LOOKING AROUND">Pan the map and the World looks around where you stop, so you can find things a drive away. Tap the cross hairs to come back to where you are.</HelpPart>
      <HelpPart title="YOUR LOCATION">It stays on this phone, and is only asked for when you tap the cross hairs. Beacon only sees which map area you look at.</HelpPart>
    </HelpButton>
  );
}

const styles = StyleSheet.create({
  map: { height: 240 },
  locate: { top: 10, right: 10 },
  /** A compass rose in the map's corner, under the attribution. */
  compass: { position: 'absolute', left: 10, bottom: 10, opacity: 0.75 },
  more: { alignSelf: 'center', marginTop: -2 },
});
