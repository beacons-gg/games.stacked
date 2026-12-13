/**
 * The cards this player dropped in stacks, and what became of them: still
 * waiting, won by another player (a Dealer-back copy came back), or taken
 * back. Kept on this phone (src/storage/shares.ts); opening it checks the
 * stacks again.
 */
import { stackItems } from '@/beacon/stacks';
import { CardWithBack } from '@/components/card-with-back';
import { Screen, SectionLabel, text } from '@/components/layout';
import { Button, Panel } from '@/components/ui';
import { cardFromId, cardId } from '@/game';
import { checkShares, markSharesSeen, shareCounts, useShares, type Share } from '@/storage/shares';
import { DEALER_BACK } from '@/cosmetics/catalog';
import { colors } from '@/theme';
import { openCard, useOpenOnce } from '@/utils/navigation';
import { variantCardName } from '@/utils/names';
import { formatDuration } from '@/world';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

/** What a row says and where it goes, by what became of the card. */
function rowFor(share: Share, id: string, now: number): { detail: string; onPress?: () => void } {
  switch (share.status) {
    case 'waiting':
      return {
        detail: `In a stack for ${formatDuration(now - share.droppedAt)}. Open the stack ›`,
        onPress: () => router.push({ pathname: '/stack/[id]', params: { id: share.stackId } }),
      };
    case 'won':
      return { detail: 'Won by another player. Your Dealer copy is in your collection ›', onPress: () => openCard(id, share.variant, DEALER_BACK) };
    case 'back':
      return { detail: 'You took it back.' };
  }
}

/** Unseen wins first, then cards still waiting, then the rest. */
const ORDER = { waiting: 1, won: 2, back: 3 } as const;
const order = (s: Share) => (s.status === 'won' && s.seen === false ? 0 : ORDER[s.status]);

function ShareRow({ share, now }: { share: Share; now: number }) {
  const id = cardId(share.rank, share.suit);
  const won = share.status === 'won';
  const { detail, onPress } = rowFor(share, id, now);
  return (
    <Pressable style={styles.row} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}>
      <CardWithBack card={cardFromId(id, share.variant)!} width={44} back={won ? DEALER_BACK : share.back} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.name}>
          {variantCardName(share.variant, share)}
          {won && share.seen === false ? <Text style={styles.new}>  NEW</Text> : null}
        </Text>
        <Text style={text.small}>{detail}</Text>
      </View>
    </Pressable>
  );
}

export default function SharedScreen() {
  const open = useOpenOnce();
  const shares = useShares();
  const [now, setNow] = useState(() => Date.now());

  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      let t: ReturnType<typeof setTimeout> | undefined;
      let left = false;
      checkShares(stackItems, { force: true })
        .catch(() => {})
        .finally(() => {
          // Seen once the player has had a moment with the list.
          if (!left) t = setTimeout(() => markSharesSeen(), 1500);
        });
      return () => {
        left = true;
        if (t) clearTimeout(t);
      };
    }, []),
  );

  const list = [...(shares ?? [])].sort((a, b) => order(a) - order(b) || (b.wonAt ?? b.droppedAt) - (a.wonAt ?? a.droppedAt));
  const { won } = shareCounts(list);

  return (
    <Screen
      kicker="SHARING"
      title="Your shared cards"
      intro="Every card you drop earns a mystery card. When another player wins one, you get a Dealer-back copy of it: the only way to get the Dealer back."
    >
      <SectionLabel right={list.length ? `${list.length} dropped · ${won} won` : undefined}>DROPPED</SectionLabel>
      <Panel style={styles.gap}>
        {shares === null ? (
          <Text style={text.small}>…</Text>
        ) : list.length === 0 ? (
          <Text style={text.small}>Nothing shared yet. Drop a spare card in a stack near you for another player to win.</Text>
        ) : (
          list.map((s) => <ShareRow key={s.item} share={s} now={now} />)
        )}
      </Panel>
      <Button label="Drop a card" size="lg" onPress={() => open('/drop')} />
      <Text style={text.small}>This list is kept on this phone. It checks the stacks each time you open it.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { color: colors.text, fontSize: 15, fontWeight: '800' },
  new: { color: colors.gold, fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
});
