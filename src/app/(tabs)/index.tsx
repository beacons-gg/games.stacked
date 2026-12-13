/**
 * Play, the first tab: the Arcade under its marquee; then today's pack and
 * objectives as two arches; then the month's community challenge; then what's
 * near you (a live raid, Street Deal).
 * Each shows its state as an indicator, so a returning player sees what's
 * waiting without opening anything.
 */
import { nextDailyReset } from '@/collection/packs';
import { Arch, ClockLabel, DiamondKicker, Marquee, ProgressRing, Wordmark } from '@/components/deco';
import { DecoIcon } from '@/components/deco-icons';
import { HowToPlay } from '@/components/how-to-play';
import { Badge, Screen, SectionLabel, text } from '@/components/layout';
import { LiveRaid } from '@/components/raid-tile';
import { StreetTile } from '@/components/street-tile';
import { Button, Diamond, Panel } from '@/components/ui';
import { MonthChallenge } from '@/components/world-card';
import { DEFAULT_GAME_DATA as data } from '@/game';
import { useNow } from '@/hooks/use-now';
import { useUpdateReady } from '@/hooks/use-ota';
import { giftLegacyDeco } from '@/storage/cosmetics';
import { todaysPack } from '@/storage/daily';
import { loadBoard } from '@/storage/progress';
import { loadProfile, loadRun, type Profile } from '@/storage/saves';
import { colors, formatScore, titleStyle } from '@/theme';
import { plural } from '@/utils/names';
import { featuredChallenge, formatDuration, formatDurationShort } from '@/world';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

const ROUNDS = data.rules.roundTargets.length;

interface Today {
  packReady: boolean;
  /** When the next pack is ready (after one was opened). */
  packAt: number;
  /** New daily objectives (the player's local midnight). */
  resetAt: number;
  dailyDone: number;
  dailyTotal: number;
  toClaim: number;
}

const run = (mode: 'new' | 'continue') => router.push({ pathname: '/run', params: { mode } });

export default function Play() {
  const [profile, setProfile] = useState<Profile | null>(null);
  // Undefined until read, so a quick tap can't start a new run over a saved one.
  const [saved, setSaved] = useState<{ round: number } | null | undefined>(undefined);
  const [today, setToday] = useState<Today | null>(null);

  const loadToday = useCallback(() => {
    Promise.all([todaysPack(), loadBoard()]).then(([pack, board]) => {
      const all = [...board.daily, ...board.achievements];
      setToday({
        packReady: !pack.claimed,
        packAt: pack.readyAt,
        resetAt: nextDailyReset(Date.now()),
        dailyDone: board.daily.filter((e) => e.progress.done).length,
        dailyTotal: board.daily.length,
        toClaim: all.filter((e) => e.progress.done && !e.progress.claimed && e.def.rewardPack).length,
      });
    });
  }, []);
  useFocusEffect(
    useCallback(() => {
      loadProfile().then(setProfile);
      loadRun().then((r) => setSaved(r ? { round: r.round } : null));
      // Players who unlocked the old Art Deco back get their Art Deco card.
      giftLegacyDeco().catch(() => null);
      loadToday();
    }, [loadToday]),
  );
  // A new pack ready, or a new day's objectives: read them again.
  const now = useNow(30_000);
  const stale = !!today && (now >= today.resetAt || (!today.packReady && now >= today.packAt));
  useEffect(() => {
    if (stale) loadToday();
  }, [stale, loadToday]);

  // The open challenge, else the next: it changes over by itself as one closes.
  const challenge = featuredChallenge(now);

  const update = useUpdateReady();
  const played = profile && profile.runs > 0 ? profile : null;
  const newPlayer = profile !== null && !played && saved === null;

  return (
    <Screen tab>
      <Wordmark />

      {update.ready ? (
        <Panel style={styles.update}>
          <Text style={styles.updateText}>A new version of STACKED is ready.</Text>
          <Button label="Restart" variant="secondary" onPress={update.restart} />
        </Panel>
      ) : null}

      <Marquee>
        <DiamondKicker>ARCADE</DiamondKicker>
        <Text style={styles.marqueeTitle} accessibilityRole="header">
          {saved === undefined ? ' ' : saved ? `Round ${saved.round} of ${ROUNDS}` : 'A new run'}
        </Text>
        <Button label={saved ? 'CONTINUE' : 'PLAY'} size="lg" style={styles.play} onPress={() => saved !== undefined && run(saved ? 'continue' : 'new')} />
        {played || saved ? (
          <View style={styles.stats}>
            {played ? (
              <>
                <DecoIcon name="trophy" size={13} color={colors.gold} />
                <Text style={styles.stat}>
                  Best <Text style={styles.statNum}>{formatScore(played.bestScore)}</Text>
                </Text>
                <Diamond size={4} style={styles.dot} />
                <Text style={styles.stat}>
                  {plural(played.wins, 'win', 'wins')} · {plural(played.runs, 'run', 'runs')}
                </Text>
              </>
            ) : null}
            {played && saved ? <Diamond size={4} style={styles.dot} /> : null}
            {saved ? (
              <Pressable accessibilityRole="button" hitSlop={14} onPress={() => run('new')}>
                <Text style={[styles.stat, text.link]}>New run</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </Marquee>

      {newPlayer ? <HowToPlay /> : null}

      <SectionLabel right={today && <ClockLabel>{formatDurationShort(today.resetAt - now)}</ClockLabel>}>TODAY</SectionLabel>
      <View style={styles.arches}>
        <Arch
          icon="pack"
          title="Daily Pack"
          hot={today?.packReady}
          status={today && (today.packReady ? '3 free cards to open' : `next one in ${formatDuration(today.packAt - now)}`)}
          onPress={() => router.push('/pack')}
        >
          {today?.packReady ? <Badge label="OPEN" /> : today && <ClockLabel>{formatDurationShort(today.packAt - now)}</ClockLabel>}
        </Arch>
        <Arch
          icon="objectives"
          title="Objectives"
          hot={!!today?.toClaim}
          status={
            today &&
            `${today.dailyDone} of ${today.dailyTotal} done today${today.toClaim ? `, ${today.toClaim} to claim` : ''}, new ones in ${formatDuration(today.resetAt - now)}`
          }
          onPress={() => router.push('/objectives')}
        >
          {today ? <ProgressRing done={today.dailyDone} total={today.dailyTotal} /> : null}
          {today?.toClaim ? <Badge label="CLAIM" /> : null}
        </Arch>
      </View>

      <MonthChallenge key={challenge.id} def={challenge} now={now} />

      <SectionLabel>NEAR YOU</SectionLabel>
      <LiveRaid />
      <StreetTile />
    </Screen>
  );
}

const styles = StyleSheet.create({
  marqueeTitle: { color: colors.text, fontSize: 30, textAlign: 'center', marginTop: 4, marginBottom: 12, ...titleStyle('black') },
  play: { alignSelf: 'stretch' },
  stats: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  stat: { color: colors.textDim, fontSize: 13, fontWeight: '700' },
  statNum: { color: colors.text, fontWeight: '900', fontVariant: ['tabular-nums'] },
  dot: { opacity: 0.7 },
  arches: { flexDirection: 'row', gap: 10 },
  update: { flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: colors.win },
  updateText: { flex: 1, color: colors.text, fontWeight: '700' },
});
