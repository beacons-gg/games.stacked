import type { NearbyCache } from '@/beacon/caches';
import type { NearbyStack } from '@/beacon/stacks';
import { colors } from '@/theme';
import { plural, variantCardName } from '@/utils/names';
import { useFormatDistance } from '@/hooks/use-units';
import { distanceMeters, playingCardOf, withinReach } from '@/world';
import { router } from 'expo-router';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CardWithBack } from './card-with-back';
import { DecoIcon } from './deco-icons';
import { Badge, Tile } from './layout';
import { PlayingCardView } from './playing-card';

/**
 * What the World tab finds around you, one tile each: what it is, its state
 * as a badge, how far beside a pin, and one look at what's inside. `away`
 * says the distance is from the player (not the map's centre).
 */
export const howFar = (distance: string, away: boolean) => `${distance}${away ? ' away' : ''}`;

type Point = { lat: number; lng: number };

/**
 * A detail screen's distance by a pin, from where the player last shared
 * their position, in sage once that's within reach: the raid's "0.3 MI", or
 * (`big`) a stack's or a cache's fact. Nothing until their position is known.
 */
export function AwayBadge({ you, at, big }: { you: Point | null; at: Point; big?: boolean }) {
  const formatDistance = useFormatDistance();
  if (!you) return null;
  const meters = distanceMeters(you, at);
  const near = withinReach(you, at);
  const said = `${howFar(formatDistance(meters), true)}${near ? ', in reach' : ''}`;
  return big ? (
    <Badge big icon="pin" label={formatDistance(meters)} tone="fact" color={near ? colors.win : undefined} accessibilityLabel={said} />
  ) : (
    <Badge icon="pin" label={formatDistance(meters).toUpperCase()} tone={near ? 'win' : 'mute'} accessibilityLabel={said} />
  );
}

/** How far, beside a pin: sage when it's from you, muted when it's from the map's centre. */
export function Distance({ meters, away }: { meters: number; away: boolean }) {
  const formatDistance = useFormatDistance();
  const color = away ? colors.win : colors.textMute;
  return (
    <View style={styles.distance}>
      <DecoIcon name="pin" size={13} color={color} />
      <Text style={[styles.distanceText, { color }]}>{formatDistance(meters)}</Text>
    </View>
  );
}

export const StackCard = memo(function StackCard({ stack, distance, away, newCards }: { stack: NearbyStack; distance: number; away: boolean; newCards: number }) {
  const formatDistance = useFormatDistance();
  const n = stack.cards.length;
  return (
    <Tile
      kicker={stack.playing ? `${stack.playing} PLAYING NOW` : undefined}
      badge={newCards ? <Badge label={`${newCards} NEW TO YOU`} /> : stack.playing ? <Badge label="LIVE" tone="win" /> : undefined}
      title={`${plural(n, 'card', 'cards')} to win`}
      value={<Distance meters={distance} away={away} />}
      status={[howFar(formatDistance(distance), away), newCards && `${newCards} new to you`, stack.playing && `${stack.playing} playing now`].filter(Boolean).join(', ')}
      onPress={() => router.push({ pathname: '/stack/[id]', params: { id: stack.id } })}
    >
      <View style={styles.fan}>
        {stack.cards.slice(0, 6).map((c) => (
          <CardWithBack key={c.unique} card={playingCardOf(c.card)} width={30} back={c.card.back} />
        ))}
        {n > 6 ? <Text style={styles.more}>+{n - 6}</Text> : null}
      </View>
    </Tile>
  );
});

export const CacheCard = memo(function CacheCard({ cache, distance, away }: { cache: NearbyCache; distance: number; away: boolean }) {
  const formatDistance = useFormatDistance();
  const card = cache.card ? playingCardOf(cache.card) : null;
  const empty = !cache.mine && cache.left === 0;
  return (
    <Tile
      kicker="CARD CACHE"
      badge={cache.mine ? <Badge label="YOURS" tone="win" /> : empty ? <Badge label="EMPTY" tone="mute" /> : <Badge label={`${cache.left} LEFT`} tone="mute" />}
      title={cache.name}
      value={<Distance meters={distance} away={away} />}
      status={howFar(formatDistance(distance), away)}
      onPress={() => router.push({ pathname: '/cache/[id]', params: { id: cache.id } })}
    >
      {card && cache.card ? (
        <View style={styles.cacheRow}>
          <PlayingCardView card={card} width={30} dimmed={empty} />
          <Text style={styles.cardName}>{variantCardName(cache.card.variant, card)}</Text>
        </View>
      ) : null}
    </Tile>
  );
});

const styles = StyleSheet.create({
  fan: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  more: { color: colors.textMute, fontSize: 12, fontWeight: '800', marginLeft: 4 },
  cacheRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '800' },
  distance: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  distanceText: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
