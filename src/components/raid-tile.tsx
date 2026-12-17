import { discoverRaids, readRaid, sendPendingRaidScores, type NearbyRaid } from '@/beacon/raids';
import { useBeacon } from '@/hooks/use-beacon';
import { useNow } from '@/hooks/use-now';
import { useShownPlayer } from '@/hooks/use-profile';
import { loadArea } from '@/location/area';
import { claimRaidReward, joinedRaids, useRaidNews, useRaidPasses } from '@/storage/raids';
import { useFormatDistance } from '@/hooks/use-units';
import { colors, palette, radius } from '@/theme';
import { canJoin, formatClock, PICKUP_RADIUS_M, RAID_OPEN_SEC, RAID_PARTY_MAX, RAID_PASS_MAX, raidMinutesLeft, WINS_PER_PASS, type RaidView } from '@/world';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Badge, Tile } from './layout';
import { HelpButton, HelpPart } from './help';
import { Avatar } from './avatar';
import { Distance, howFar } from './nearby-cards';
import { ProgressBar } from './ui';
import { plural } from '@/utils/names';

/**
 * The player's raids, read each time the screen is shown: one you're in.
 * Those you played in that broke the House while you were away have their
 * card added to your collection here, and become news (RaidWon). With
 * `findNearby`, also one near you that you can join.
 */
function useRaids(findNearby: boolean) {
  const wallet = useBeacon().wallet;
  const myDid = wallet?.account.did ?? null;
  const [mine, setMine] = useState<RaidView | null>(null);
  const [nearby, setNearby] = useState<NearbyRaid | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      if (findNearby) {
        loadArea()
          .then((area) => (area?.fromDevice ? discoverRaids(area) : []))
          .then((near) => !cancelled && setNearby(near.find((r) => canJoin(r, myDid)) ?? null))
          .catch(() => !cancelled && setNearby(null));
      }
      (async () => {
        // Scores from runs that couldn't reach their raid go first, so they count below.
        if (wallet) await sendPendingRaidScores(wallet).catch(() => {});
        // Raids you played in: one still open, or one that broke the House (its card joins your collection).
        const views = (await Promise.all((await joinedRaids()).map((id) => readRaid(id).catch(() => null)))).filter((v) => v !== null);
        for (const view of views) if (view.beaten && myDid) await claimRaidReward(view, myDid).catch(() => null);
        if (!cancelled) setMine(views.find((v) => v.open) ?? null);
      })().catch(() => {});
      return () => {
        cancelled = true;
      };
    }, [findNearby, myDid, wallet]),
  );
  return { mine, nearby };
}

const openRaid = (id: string) => router.push({ pathname: '/raid/[id]', params: { id } });

/** News of a raid you played in that broke the House while you were away, until you open it. */
export function RaidWon() {
  const won = useRaidNews();
  if (!won) return null;
  return <Tile kicker="RAID" title="The House is broken" detail="Your card is in your collection." badge={<Badge label="RAID WON" tone="win" />} onPress={() => openRaid(won)} />;
}

/**
 * The raid tile (doc/raids.md), on the World tab over its list of raids near
 * you (`listed`): a raid you're in that isn't listed, or (with none listed)
 * progress toward the next raid pass, one per three won runs, and a way to
 * start one (the section's ticket shows the passes).
 */
export function RaidTile({ listed }: { listed: string[] }) {
  const passes = useRaidPasses();
  const { mine } = useRaids(false);
  const now = useNow(60_000);
  const count = passes?.passes ?? 0;
  const wins = passes?.wins ?? 0;
  const start = () => router.push('/raid/start');

  /** What the tile leads with: a raid you're in, then your passes. */
  const content = (): { detail: string; badge?: ReactNode; onPress: () => void } | null => {
    if (mine && !listed.includes(mine.id))
      return {
        detail: `You’re in a raid: ${raidMinutesLeft(mine.endsAt - now)} left, ${plural(mine.party.length, 'player', 'players')}.`,
        badge: <Badge label="IN A RAID" />,
        onPress: () => openRaid(mine.id),
      };
    if (listed.length) return null;
    if (count) return { detail: `You have ${plural(count, 'raid pass', 'raid passes')}. Start a raid where you are.`, onPress: start };
    return { detail: 'Win runs to earn a raid pass, then break the House with players nearby.', onPress: start };
  };
  const shown = content();
  if (!shown) return null;
  const { detail, badge, onPress } = shown;
  return (
    <Tile title="Raids" detail={detail} badge={badge} onPress={onPress}>
      <PassProgress passes={count} wins={wins} />
    </Tile>
  );
}

/**
 * For Play: news of a raid you played in that broke the House, then a raid
 * you're in or one near you, ruled in rose, its clock running, the House's
 * bar.
 */
export function LiveRaid() {
  const { mine, nearby } = useRaids(true);
  const live = mine ?? nearby;
  return (
    <>
      <RaidWon />
      {live && !live.beaten ? <RaidOnClock raid={live} /> : null}
    </>
  );
}

/**
 * A raid on the clock, ruled in rose, with the House's bar, and how far
 * (from you, unless not `away`: from the map's centre). With `party` (the
 * World tab) who's in it, by the distance. Once the House breaks it says so;
 * once its time runs out it's gone.
 */
export function RaidOnClock({ raid, away = true, party = false }: { raid: RaidView | NearbyRaid; away?: boolean; party?: boolean }) {
  const formatDistance = useFormatDistance();
  // A beaten raid shows no clock: nothing to count.
  const left = raid.endsAt - useNow(1000, raid.beaten ? 0 : raid.endsAt);
  if (left <= 0) return null;
  const distance = 'distance' in raid ? raid.distance : null;
  const where = distance === null ? 'your raid' : howFar(formatDistance(distance), away);
  const foot = party ? (
    <View style={styles.foot}>
      <View style={styles.faces}>
        {raid.party.map((p) => (
          <Face key={p.did} did={p.did} />
        ))}
      </View>
      {distance === null ? null : <Distance meters={distance} away={away} />}
    </View>
  ) : null;
  if (raid.beaten) {
    return (
      <Tile kicker="RAID" title="The House is broken" badge={<Badge label="BEATEN" tone="win" />} status={where} onPress={() => openRaid(raid.id)}>
        <ProgressBar fraction={1} color={colors.win} height={9} />
        {foot}
      </Tile>
    );
  }
  return (
    <Tile
      kicker="RAID"
      accent={palette.rose}
      title="Break the House"
      badge={<Badge label={formatClock(left)} tone="raid" icon="clock" />}
      status={`${where}, ${plural(raid.party.length, 'player', 'players')}, ${raidMinutesLeft(left)} left`}
      onPress={() => openRaid(raid.id)}
    >
      <ProgressBar fraction={raid.total / Math.max(1, raid.target)} height={9} />
      {foot}
    </Tile>
  );
}

/** A raider's face, overlapping the one before. */
function Face({ did }: { did: string }) {
  const { profile } = useShownPlayer(did);
  return (
    <View style={styles.face}>
      <Avatar did={did} profile={profile} size={24} />
    </View>
  );
}

/** The passes you hold, as ticket stubs: dashed slots, gold for each pass. */
export function PassSlots({ passes }: { passes: number }) {
  return (
    <View style={styles.slots} accessible accessibilityLabel={`${passes} of ${RAID_PASS_MAX} raid passes`}>
      {Array.from({ length: RAID_PASS_MAX }, (_, i) => (
        <View key={i} style={[styles.slot, i < passes && styles.slotHeld]} />
      ))}
      <Text style={styles.slotCount}>
        {passes} OF {RAID_PASS_MAX} PASSES
      </Text>
    </View>
  );
}

/** The raid rules behind "?", on a raid and on Start a raid, with the screen's own `children` in the middle. */
export function RaidHelp({ children }: { children?: ReactNode }) {
  const formatDistance = useFormatDistance();
  return (
    <HelpButton title="Raids">
      <HelpPart title="BREAK THE HOUSE">
        {`A raid is open for ${RAID_OPEN_SEC / 60} minutes. Up to ${RAID_PARTY_MAX} players near it play raid runs (one round, every hand counts) as many as they like, and every hand knocks the House down. The House grows a little with each new player, but less than a player adds. Every raider starts with the House rule.`}
      </HelpPart>
      {children}
      <HelpPart title="THE REWARD">Beat the House in time and everyone who played gets the same card, with the San Juan Islands back that only raids give.</HelpPart>
      <HelpPart title="WHERE IT IS">{`Play within ${formatDistance(PICKUP_RADIUS_M)} of the raid. It sits in the middle of a block-sized map square, never where someone stood.`}</HelpPart>
    </HelpButton>
  );
}

/** Wins toward the next raid pass, as pips: the raid tile and Start a raid. */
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
  slots: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  slot: { width: 40, height: 24, borderRadius: 2, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.goldEdge },
  slotHeld: { backgroundColor: colors.gold, borderColor: colors.gold, borderStyle: 'solid' },
  slotCount: { flex: 1, textAlign: 'right', color: colors.textMute, fontSize: 12, fontWeight: '900', letterSpacing: 1.5 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  pips: { flexDirection: 'row', gap: 4 },
  pip: { width: 26, height: 8, borderRadius: radius, backgroundColor: colors.bgDeep, borderWidth: 1, borderColor: colors.line },
  pipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  progressText: { color: colors.textMute, fontSize: 12, fontWeight: '700' },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  faces: { flexDirection: 'row', paddingLeft: 6 },
  /** Ruled in the panel's colour, so overlapping faces stay apart. */
  face: { marginLeft: -6, borderRadius: 14, borderWidth: 2, borderColor: colors.panel },
});
