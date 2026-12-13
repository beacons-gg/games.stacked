import { STREET_BACK } from '@/cosmetics/catalog';
import { DEFAULT_GAME_DATA as data, sortCards } from '@/game';
import { useNow } from '@/hooks/use-now';
import { peekStreet } from '@/storage/street';
import { colors, formatScore } from '@/theme';
import { plural } from '@/utils/names';
import { dayOver, formatDuration, nextDeal, POCKET_CARDS, STREET_PLAYS, streetDay, streetRewards, type StreetSession } from '@/world';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Badge, SectionLabel, Tile } from './layout';
import { Pips } from './ui';
import { CardBack } from './pack';
import { CardWithBack } from './card-with-back';
import { CardSlot, PlayingCardView } from './playing-card';

const MINI = 30;

/**
 * The way into Street Deal, showing where the day stands: a new deal waiting,
 * pips for the plays left and the score so far, a card to keep, or done until
 * midnight. Underneath, the day at a glance: two face-down pocket cards on a
 * new day, the hand as it fills its seven places, the cards on offer, then the
 * one kept. (The words are for screen readers.) As a `section` (the World
 * tab), it comes under its own label, with the pips beside it.
 */
export function StreetTile({ section }: { section?: boolean }) {
  // Undefined until read; null when a new deal is waiting.
  const [session, setSession] = useState<StreetSession | null | undefined>(undefined);
  const now = useNow(60_000);
  // Read again when the screen is shown, and when midnight passes while it is.
  const read = useCallback(() => void peekStreet(Date.now()).then(setSession), []);
  useFocusEffect(read);
  const day = streetDay(now);
  useEffect(read, [day, read]);

  const slots = (filled: number) => Array.from({ length: Math.max(0, data.rules.handSize - filled) }, (_, i) => <CardSlot key={`slot-${i}`} width={MINI} label="" />);
  let status = '';
  let badge: ReactNode = undefined;
  let pips: ReactNode = null;
  let score: number | null = null;
  let cards: ReactNode = null;
  if (session === null) {
    status = 'Today’s cards are lying on your streets. Walk to pick them up.';
    badge = <Badge label="NEW DEAL" />;
    cards = [...Array.from({ length: POCKET_CARDS }, (_, i) => <CardBack key={`pocket-${i}`} width={MINI} design={STREET_BACK} />), ...slots(POCKET_CARDS)];
  } else if (session) {
    const run = session.run;
    if (!dayOver(session, now)) {
      const left = run.playsRemaining;
      status = run.stats.handsPlayed
        ? `${formatScore(run.totalScore)} so far · ${plural(left, 'play', 'plays')} left today`
        : `${plural(run.hand.length, 'card', 'cards')} in hand · ${plural(left, 'play', 'plays')} today`;
      pips = <Pips total={STREET_PLAYS} left={left} color={colors.gold} />;
      if (run.stats.handsPlayed) score = run.totalScore;
      const hand = sortCards(run.hand, 'rank');
      cards = [...hand.map((c) => <PlayingCardView key={c.id} card={c} width={MINI} />), ...slots(hand.length)];
    } else {
      const offer = streetRewards(data, run, session.day, session.who);
      score = run.totalScore;
      if (session.kept === null) {
        status = `Your day ended at ${formatScore(run.totalScore)}. Keep a card from your best hand.`;
        badge = <Badge label="1 TO KEEP" />;
      } else {
        status = `${formatScore(run.totalScore)} today · a new deal in ${formatDuration(nextDeal(now) - now)}`;
        badge = <Badge label="DONE" tone="mute" />;
      }
      cards = offer
        .filter((r) => session.kept === null || r.card.id === session.kept)
        .map((r) => <CardWithBack key={r.card.id} card={r.card} width={MINI} back={STREET_BACK} />);
    }
  }
  const value = score === null ? undefined : <Text style={styles.score}>{formatScore(score)}</Text>;
  return (
    <>
      {section ? (
        <SectionLabel icon="street" right={pips}>
          STREET DEAL
        </SectionLabel>
      ) : null}
      <Tile
        kicker="WALK · PICK UP · PLAY"
        title="Street Deal"
        untitled={section}
        // Under the section label the pips are beside it, and the score goes up by the badge: the cards take the row.
        badge={section ? (value || badge ? <>{value}{badge}</> : undefined) : (badge ?? pips)}
        value={section ? undefined : value}
        status={status}
        onPress={() => router.push('/street')}
      >
        <View style={styles.row}>{cards}</View>
      </Tile>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 5, flexWrap: 'wrap' },
  score: { color: colors.gold, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
