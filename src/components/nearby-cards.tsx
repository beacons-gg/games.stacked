import type { NearbyCache } from '@/beacon/caches';
import type { NearbyRaid } from '@/beacon/raids';
import type { NearbyStack } from '@/beacon/stacks';
import { getVariant, DEFAULT_GAME_DATA as data } from '@/game';
import { colors } from '@/theme';
import { plural, variantCardName } from '@/utils/names';
import { distanceMeters, formatDistance, playingCardOf, RAID_PARTY_MAX, raidMinutesLeft, withinReach } from '@/world';
import { router } from 'expo-router';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CardWithBack } from './card-with-back';
import { Badge, text, Tile } from './layout';
import { PlayingCardView } from './playing-card';
import { ProgressBar } from './ui';

/**
 * What Discover finds around you, one card each, in Home's card language:
 * what it is and how far, its status as a badge, a title, and one look at
 * what's inside. `away` says the distance is from the player (not the map).
 */
const howFar = (distance: number, away: boolean) => `${formatDistance(distance).toUpperCase()}${away ? ' AWAY' : ''}`;
const where = (kind: string, distance: number, away: boolean) => `${kind} · ${howFar(distance, away)}`;

/** A detail screen's "0.3 MI AWAY", green once the player is within reach. Nothing until their position is known. */
export function AwayBadge({ you, at }: { you: { lat: number; lng: number } | null; at: { lat: number; lng: number } }) {
  if (!you) return null;
  return <Badge label={howFar(distanceMeters(you, at), true)} tone={withinReach(you, at) ? 'win' : 'mute'} />;
}

export function RaidCard({ raid, distance, away, now }: { raid: NearbyRaid; distance: number; away: boolean; now: number }) {
  const pct = Math.min(1, raid.total / Math.max(1, raid.target));
  return (
    <Tile
      kicker={where('RAID', distance, away)}
      badge={raid.beaten ? <Badge label="BEATEN" tone="win" /> : <Badge label={`${raidMinutesLeft(raid.endsAt - now).toUpperCase()} LEFT`} />}
      title={raid.beaten ? 'The House is broken' : 'Break the House'}
      detail={`${raid.party.length} of ${RAID_PARTY_MAX} players · ${Math.round(pct * 100)}% there`}
      onPress={() => router.push({ pathname: '/raid/[id]', params: { id: raid.id } })}
    >
      <ProgressBar fraction={pct} color={raid.beaten ? colors.win : colors.gold} />
    </Tile>
  );
}

export const StackCard = memo(function StackCard({ stack, distance, away, newCards }: { stack: NearbyStack; distance: number; away: boolean; newCards: number }) {
  const n = stack.cards.length;
  return (
    <Tile
      kicker={where('CARD STACK', distance, away)}
      badge={newCards ? <Badge label={`${newCards} NEW TO YOU`} /> : stack.playing ? <Badge label="LIVE" tone="win" /> : undefined}
      title={`${plural(n, 'card', 'cards')} to win`}
      detail={stack.playing ? `${stack.playing} playing for them now` : 'Clear a short run to pick one'}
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
  const card = cache.card ? playingCardOf(cache.card) : null;
  const empty = !cache.mine && cache.left === 0;
  return (
    <Tile
      kicker={where('CARD CACHE', distance, away)}
      badge={cache.mine ? <Badge label="YOURS" tone="win" /> : empty ? <Badge label="EMPTY" tone="mute" /> : <Badge label={`${cache.left} LEFT`} />}
      title={cache.name}
      onPress={() => router.push({ pathname: '/cache/[id]', params: { id: cache.id } })}
    >
      {card && cache.card ? (
        <View style={styles.cacheRow}>
          <PlayingCardView card={card} width={30} dimmed={empty} />
          <View style={{ flex: 1 }}>
            <Text style={styles.cardName}>{variantCardName(cache.card.variant, card)}</Text>
            <Text style={text.small}>{getVariant(data, cache.card.variant).description}</Text>
          </View>
        </View>
      ) : null}
    </Tile>
  );
});

const styles = StyleSheet.create({
  fan: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  more: { color: colors.textMute, fontSize: 12, fontWeight: '800', marginLeft: 4 },
  cacheRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName: { color: colors.text, fontSize: 14, fontWeight: '800' },
});
