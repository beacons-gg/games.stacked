/**
 * Play, the first tab: Arcade first; then what's waiting today, your deck,
 * and the World, each showing its state so a returning player sees what's new
 * without opening anything.
 */
import { activeBacks, activeDeck, collectibleCount, countSpares, groupCollection } from '@/collection/deck';
import { nextDailyReset } from '@/collection/packs';
import { Badge, SectionLabel, TAB_EDGES, Tile } from '@/components/layout';
import { CardSlot } from '@/components/playing-card';
import { CardWithBack } from '@/components/card-with-back';
import { giftLegacyDeco } from '@/storage/cosmetics';
import { HowToPlay } from '@/components/how-to-play';
import { Button, Panel } from '@/components/ui';
import { DiscoverTile } from '@/components/discover-tile';
import { RaidTile } from '@/components/raid-tile';
import { StreetTile } from '@/components/street-tile';
import { WorldCard } from '@/components/world-card';
import { cardFromId, DEFAULT_GAME_DATA as data, type DeckVariants } from '@/game';
import { useBeacon } from '@/hooks/use-beacon';
import { useUpdateReady } from '@/hooks/use-ota';
import { loadAllCards } from '@/storage/collection';
import { todaysPack } from '@/storage/daily';
import { loadDeck, loadDeckBacks } from '@/storage/deck';
import { loadBoard } from '@/storage/progress';
import { loadProfile, loadRun, type Profile } from '@/storage/saves';
import { colors, formatScore, titleStyle } from '@/theme';
import { formatDuration } from '@/world';
import { router, useFocusEffect } from 'expo-router';
import { openTab } from '@/utils/navigation';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

const SLOTS = data.rules.variantSlots;
const ROUNDS = data.rules.roundTargets.length;

function Logo({ big }: { big: boolean }) {
  const tilt = ['-10deg', '-3deg', '5deg'];
  const tint = [colors.chips, colors.mult, colors.gold];
  const s = big ? 1 : 0.7;
  return (
    <View style={styles.logo}>
      <View style={{ width: 96 * s, height: 92 * s, marginBottom: 6 * s }}>
        {tilt.map((t, i) => (
          // The entering animation owns the wrapper's transform; the tilt goes on the child.
          <Animated.View key={t} entering={FadeInUp.delay(i * 60).duration(260)} style={[styles.logoSlot, { left: i * 22 * s, top: (10 - i * 6) * s }]}>
            <View style={[styles.logoCard, { width: 52 * s, height: 74 * s, backgroundColor: tint[i], transform: [{ rotate: t }] }]} />
          </Animated.View>
        ))}
      </View>
      <Text style={[styles.logoText, { fontSize: big ? 56 : 42 }]} accessibilityRole="header">
        STACKED
      </Text>
      {big ? <Text style={styles.tagline}>Build combinations. Stack multipliers. Break the score.</Text> : null}
    </View>
  );
}

interface Today {
  packReady: boolean;
  /** Until the next pack (after one was opened). */
  packIn: number;
  /** Until new daily objectives (the player's local midnight). */
  resetIn: number;
  dailyDone: number;
  dailyTotal: number;
  toClaim: number;
}

export default function Home() {
  const beacon = useBeacon();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [saved, setSaved] = useState<{ round: number } | null>(null);
  const [today, setToday] = useState<Today | null>(null);
  const [deck, setDeck] = useState<{ cards: DeckVariants; backs: Record<string, string>; found: number; spares: number } | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadProfile().then(setProfile);
      loadRun().then((r) => setSaved(r ? { round: r.round } : null));
      // Players who unlocked the old Art Deco back get their Art Deco card first.
      giftLegacyDeco()
        .catch(() => null)
        .then(() => Promise.all([loadDeck(), loadAllCards(), loadDeckBacks()]))
        .then(([savedDeck, owned, savedBacks]) => {
          const cards = activeDeck(data, savedDeck, owned);
          const entries = groupCollection(data, owned);
          setDeck({ cards, backs: activeBacks(data, cards, savedBacks, owned), found: entries.length, spares: countSpares(entries) });
        });
      Promise.all([todaysPack(), loadBoard()]).then(([pack, board]) => {
        const all = [...board.daily, ...board.achievements];
        setToday({
          packReady: !pack.claimed,
          packIn: pack.readyAt - Date.now(),
          resetIn: nextDailyReset(Date.now()) - Date.now(),
          dailyDone: board.daily.filter((e) => e.progress.done).length,
          dailyTotal: board.daily.length,
          toClaim: all.filter((e) => e.progress.done && !e.progress.claimed && e.def.rewardPack).length,
        });
      });
    }, []),
  );

  const update = useUpdateReady();
  const newPlayer = profile !== null && profile.runs === 0 && !saved;
  const did = beacon.wallet?.account.did;
  const deckCards = Object.entries(deck?.cards ?? {});

  return (
    <SafeAreaView style={styles.safe} edges={TAB_EDGES}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.col}>
          <Logo big={newPlayer} />

          {update.ready ? (
            <Panel style={styles.update}>
              <Text style={styles.updateText}>A new version of STACKED is ready.</Text>
              <Button label="Restart" variant="secondary" onPress={update.restart} />
            </Panel>
          ) : null}

          {/* Play. */}
          <Animated.View entering={FadeIn.delay(150).duration(200)} style={styles.play}>
            {saved ? (
              <>
                <Button
                  label="CONTINUE"
                  sublabel={`Round ${saved.round} of ${ROUNDS}`}
                  size="lg"
                  onPress={() => router.push({ pathname: '/run', params: { mode: 'continue' } })}
                />
                <Button label="Start a new run" variant="ghost" onPress={() => router.push({ pathname: '/run', params: { mode: 'new' } })} />
              </>
            ) : (
              <Button label="PLAY" sublabel={newPlayer ? undefined : 'a new Arcade run'} size="lg" onPress={() => router.push({ pathname: '/run', params: { mode: 'new' } })} />
            )}
            {profile && profile.runs > 0 ? (
              <Text style={styles.stats}>
                Best <Text style={styles.statNum}>{formatScore(profile.bestScore)}</Text> · {profile.wins} {profile.wins === 1 ? 'win' : 'wins'} in {profile.runs}{' '}
                {profile.runs === 1 ? 'run' : 'runs'}
              </Text>
            ) : null}
          </Animated.View>

          {newPlayer ? <HowToPlay /> : null}

          {/* Today. */}
          <SectionLabel right={today ? `new objectives in ${formatDuration(today.resetIn)}` : undefined}>TODAY</SectionLabel>
          <View style={styles.pair}>
            <Tile
              style={styles.half}
              title="Daily Pack"
              detail={today ? (today.packReady ? '3 free cards to open' : `Next one in ${formatDuration(today.packIn)}`) : ' '}
              badge={today ? today.packReady ? <Badge label="READY" /> : <Badge label="OPENED" tone="mute" /> : undefined}
              onPress={() => router.push('/pack')}
            />
            <Tile
              style={styles.half}
              title="Objectives"
              detail={today ? `${today.dailyDone} of ${today.dailyTotal} done today` : ' '}
              badge={
                !today ? undefined : today.toClaim ? (
                  <Badge label={`${today.toClaim} TO CLAIM`} />
                ) : today.dailyDone === today.dailyTotal ? (
                  <Badge label="ALL DONE" tone="win" />
                ) : (
                  <Badge label="IN PROGRESS" tone="mute" />
                )
              }
              onPress={() => router.push('/objectives')}
            />
          </View>

          {/* Your deck. */}
          <SectionLabel right={deck ? `${deck.found} of ${collectibleCount(data)} found` : undefined}>YOUR DECK</SectionLabel>
          <Tile
            title="Collection"
            detail={
              deck?.found
                ? `${deckCards.length} of ${SLOTS} variant slots in use`
                : 'Card variants you find go here. Put up to five in your Arcade deck.'
            }
            badge={deck?.spares ? <Badge label={`${deck.spares} SPARE${deck.spares === 1 ? '' : 'S'}`} tone="mute" /> : undefined}
            onPress={() => openTab('/collection')}
          >
            <View style={styles.deckRow}>
              {Array.from({ length: SLOTS }, (_, i) => {
                const slot = deckCards[i];
                return slot ? (
                  <CardWithBack key={slot[0]} card={cardFromId(slot[0], slot[1])!} width={36} back={deck?.backs[slot[0]]} />
                ) : (
                  <CardSlot key={i} width={40} label="+" />
                );
              })}
            </View>
          </Tile>

          {/* The World. */}
          <SectionLabel>THE WORLD</SectionLabel>
          <StreetTile />
          <WorldCard />
          <RaidTile myDid={did ?? null} />
          <DiscoverTile myDid={did ?? null} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, padding: 16, paddingBottom: 40 },
  col: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: 12 },
  logo: { alignItems: 'center', paddingTop: 8 },
  logoSlot: { position: 'absolute' },
  logoCard: { borderRadius: 9, borderWidth: 3, borderColor: colors.cardFace },
  logoText: { color: colors.text, letterSpacing: 6, ...titleStyle('black') },
  tagline: { color: colors.textDim, fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 2 },
  play: { gap: 6, marginTop: 4 },
  stats: { color: colors.textMute, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  statNum: { color: colors.gold, fontWeight: '900', fontVariant: ['tabular-nums'] },
  pair: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  deckRow: { flexDirection: 'row', gap: 8 },
  update: { flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: colors.win },
  updateText: { flex: 1, color: colors.text, fontWeight: '700' },
});
