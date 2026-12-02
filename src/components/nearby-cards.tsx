import type { NearbyCache } from '@/beacon/caches';
import type { NearbyRaid } from '@/beacon/raids';
import type { NearbyStack } from '@/beacon/stacks';
import { getVariant, DEFAULT_GAME_DATA as data } from '@/game';
import { colors, radius } from '@/theme';
import { variantCardName } from '@/utils/names';
import { formatDistance, playingCardOf, RAID_PARTY_MAX, raidMinutesLeft } from '@/world';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { CardWithBack } from './card-with-back';
import { Badge, Tile } from './layout';
import { PlayingCardView } from './playing-card';

/**
 * What Discover finds around you, one card each, in Home's card language:
 * what it is and how far, its status as a badge, a title, and one look at
 * what's inside. `away` says the distance is from the player (not the map).
 */
const where = (kind: string, distance: number, away: boolean) => `${kind} · ${formatDistance(distance).toUpperCase()}${away ? ' AWAY' : ''}`;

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
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: raid.beaten ? colors.win : colors.gold }]} />
      </View>
    </Tile>
  );
}

export function StackCard({ stack, distance, away, newCards }: { stack: NearbyStack; distance: number; away: boolean; newCards: number }) {
  const n = stack.cards.length;
  return (
    <Tile
      kicker={where('CARD STACK', distance, away)}
      badge={newCards ? <Badge label={`${newCards} NEW TO YOU`} /> : stack.playing ? <Badge label="LIVE" tone="win" /> : undefined}
      title={`${n} card${n === 1 ? '' : 's'} to win`}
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
}

export function CacheCard({ cache, distance, away }: { cache: NearbyCache; distance: number; away: boolean }) {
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
            <Text style={styles.small}>{getVariant(data, cache.card.variant).description}</Text>
          </View>
        </View>
      ) : null}
    </Tile>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: radius, backgroundColor: colors.bgDeep, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius },
  fan: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  more: { color: colors.textMute, fontSize: 12, fontWeight: '800', marginLeft: 4 },
  cacheRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName: { color: colors.text, fontSize: 14, fontWeight: '800' },
  small: { color: colors.textMute, fontSize: 12, lineHeight: 17 },
});
