import type { DeckCopy } from '@/collection/deck';
import type { FrameTier } from '@/cosmetics/catalog';
import { cardFromId, type DeckVariants, type PlayingCard } from '@/game';
import { variantCardName } from '@/utils/names';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { deckCardWidth, deckSlots, DeckSlot } from './deck-bar';
import { text } from './layout';
import { Sheet, SHEET_MARGIN, SHEET_MAX } from './sheet';
import { PANEL_INSET } from './ui';

/**
 * A full deck doesn't refuse a card: it asks which one to swap out. A sheet
 * with the five deck cards; a tap on one makes the swap.
 */
export function DeckSwapSheet({
  incoming,
  deck,
  backs,
  frameOf,
  onPick,
  onClose,
}: {
  incoming: DeckCopy | null;
  deck: DeckVariants;
  backs: Record<string, string>;
  frameOf: (card: PlayingCard) => FrameTier | null;
  onPick: (out: string) => void;
  onClose: () => void;
}) {
  const { width } = useWindowDimensions();
  const w = deckCardWidth(Math.min(width - SHEET_MARGIN * 2, SHEET_MAX) - PANEL_INSET * 2, 50);
  return (
    <Sheet visible={!!incoming} onClose={onClose} closeLabel="Cancel">
      <Text style={text.kicker}>YOUR DECK IS FULL</Text>
      <Text style={text.heading} accessibilityRole="header">
        Swap {incoming ? variantCardName(incoming.variant, cardFromId(incoming.card)!) : ''} in for…
      </Text>
      <View style={styles.slots}>
        {deckSlots(deck).map((s) => (
          <Pressable
            key={s.card}
            onPress={() => onPick(s.card)}
            accessibilityRole="button"
            accessibilityLabel={`Swap out ${variantCardName(s.variant, s.playing)}`}
            style={({ pressed }) => pressed && { opacity: 0.6 }}
          >
            <DeckSlot playing={s.playing} back={backs[s.card]} width={w} frame={frameOf(s.playing)} />
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  slots: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingVertical: 4 },
});
