import { discoverRaids, readRaid, sendPendingRaidScores, type NearbyRaid } from '@/beacon/raids';
import { useBeacon } from '@/hooks/use-beacon';
import { loadArea } from '@/location/area';
import { claimRaidReward, joinedRaids, useRaidPasses } from '@/storage/raids';
import { colors, radius } from '@/theme';
import { canJoin, formatDistance, RAID_PARTY_MAX, RAID_PASS_MAX, raidMinutesLeft, WINS_PER_PASS, type RaidView } from '@/world';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Badge, Tile } from './layout';
import { plural } from '@/utils/names';

/**
 * Home's raid tile (doc/raids.md): progress toward the next raid pass (one
 * per three won runs), passes to spend, a raid you're in or one near you, and
 * news of a raid you played in that broke the House while you were away (its
 * card is added here).
 */
export function RaidTile({ myDid }: { myDid: string | null }) {
  const passes = useRaidPasses();
  const wallet = useBeacon().wallet;
  const [mine, setMine] = useState<RaidView | null>(null);
  const [nearby, setNearby] = useState<NearbyRaid | null>(null);
  const [won, setWon] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      setNow(Date.now());
      // Raids near you, found alongside the raids you played in.
      loadArea()
        .then((area) => (area?.fromDevice ? discoverRaids(area) : []))
        .then((near) => !cancelled && setNearby(near.find((r) => canJoin(r, myDid)) ?? null))
        .catch(() => {});
      (async () => {
        // Scores from runs that couldn't reach their raid go first, so they count below.
        if (wallet) await sendPendingRaidScores(wallet).catch(() => {});
        // Raids you played in: one still open, or one that broke the House (its card joins your collection).
        const views = (await Promise.all((await joinedRaids()).map((id) => readRaid(id).catch(() => null)))).filter((v) => v !== null);
        for (const view of views) {
          if (view.beaten && myDid && (await claimRaidReward(view, myDid).catch(() => null)) && !cancelled) setWon(view.id);
        }
        if (!cancelled) setMine(views.find((v) => v.open) ?? null);
      })();
      return () => {
        cancelled = true;
      };
    }, [myDid, wallet]),
  );

  const count = passes?.passes ?? 0;
  const wins = passes?.wins ?? 0;
  const open = (id: string) => router.push({ pathname: '/raid/[id]', params: { id } });

  const start = () => router.push('/raid/start');

  /** What the tile leads with: news first, then a raid you're in, one nearby, your passes. */
  const content = (): { detail: string; badge?: ReactNode; onPress: () => void } => {
    if (won) return { detail: 'A raid you played in broke the House. Your card is in your collection.', badge: <Badge label="RAID WON" tone="win" />, onPress: () => open(won) };
    if (mine)
      return {
        detail: `You’re in a raid: ${raidMinutesLeft(mine.endsAt - now)} left, ${plural(mine.party.length, 'player', 'players')}.`,
        badge: <Badge label="IN A RAID" />,
        onPress: () => open(mine.id),
      };
    if (nearby)
      return {
        detail: `A raid ${formatDistance(nearby.distance)} away: ${nearby.party.length} of ${RAID_PARTY_MAX} players, ${raidMinutesLeft(nearby.endsAt - now)} left.`,
        badge: <Badge label="RAID NEARBY" />,
        onPress: () => open(nearby.id),
      };
    if (count) return { detail: `You have ${plural(count, 'raid pass', 'raid passes')}. Start a raid where you are.`, badge: <Badge label={`${count} PASS${count === 1 ? '' : 'ES'}`} />, onPress: start };
    return { detail: 'Win runs to earn a raid pass, then break the House with players nearby.', onPress: start };
  };
  const { detail, badge, onPress } = content();

  return (
    <Tile title="Raids" detail={detail} badge={badge} onPress={onPress}>
      <PassProgress passes={count} wins={wins} />
      {count && (won || mine || nearby) ? (
        // The tile is showing a raid; a pass can still start one here.
        <Pressable onPress={start} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>Start a raid here ({plural(count, 'pass', 'passes')}) ›</Text>
        </Pressable>
      ) : null}
    </Tile>
  );
}

/** Wins toward the next raid pass, as pips: Home's raid tile and Start a raid. */
export function PassProgress({ passes, wins }: { passes: number; wins: number }) {
  return (
    <View style={styles.progress} accessibilityLabel={`${wins} of ${WINS_PER_PASS} wins toward your next raid pass`}>
      <View style={styles.pips}>
        {Array.from({ length: WINS_PER_PASS }, (_, i) => (
          <View key={i} style={[styles.pip, i < wins && styles.pipOn]} />
        ))}
      </View>
      <Text style={styles.progressText}>
        {passes >= RAID_PASS_MAX
          ? wins >= WINS_PER_PASS
            ? 'Next pass waiting: use one to make room'
            : `${RAID_PASS_MAX} passes: the most you can hold`
          : `${wins} of ${WINS_PER_PASS} wins to your next pass`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  pips: { flexDirection: 'row', gap: 4 },
  pip: { width: 26, height: 8, borderRadius: radius, backgroundColor: colors.bgDeep, borderWidth: 1, borderColor: colors.line },
  pipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  progressText: { color: colors.textMute, fontSize: 12, fontWeight: '700' },
  link: { color: colors.gold, fontSize: 13, fontWeight: '800', marginTop: 6 },
});
