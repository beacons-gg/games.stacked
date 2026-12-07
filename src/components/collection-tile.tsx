import type { CollectionEntry } from '@/collection/deck';
import { backName, type FrameTier } from '@/cosmetics/catalog';
import { cardLabel, type PlayingCard } from '@/game';
import { colors, textGlyphs } from '@/theme';
import { variantCardName } from '@/utils/names';
import { openCard } from '@/utils/navigation';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { cardWidthIn, CardWithBack, CornerMark } from './card-with-back';
import { backPeek, CardSlot } from './playing-card';

/**
 * Collection grid tiles. Every tile is the same size (the card, its back
 * peeking out top right, and a one-line footer), so rows line up whatever
 * the copy: the back shows as art, never as an extra line of text.
 */
const FOOTER = 14;
const MIN_TILE = 52;

/** The width of each tile so whole columns (at least four) fill `inner` points exactly. */
export function tileWidth(inner: number, gap: number): number {
  const cols = Math.max(4, Math.min(8, Math.floor((inner + gap) / (MIN_TILE + gap))));
  return Math.floor((inner - gap * (cols - 1)) / cols);
}

/** Memoized: an edit-mode tap re-renders the screen, but only the tiles whose deck state changed. */
export const OwnedTile = memo(function OwnedTile({
  entry,
  width,
  frame,
  inDeck,
  editing,
  onPress,
}: {
  entry: CollectionEntry;
  width: number;
  frame: FrameTier | null;
  inDeck: boolean;
  /** Edit mode: a tap puts the card in the deck or takes it out, and the corner says which. */
  editing: boolean;
  onPress: (entry: CollectionEntry) => void;
}) {
  const card = cardWidthIn(width);
  const name = `${variantCardName(entry.variant, entry.playing)}, ${backName(entry.back)} back`;
  const extras = [entry.copies > 1 ? `${entry.copies} copies` : '', entry.world ? 'World card' : '', inDeck ? 'in your deck' : ''].filter(Boolean).join(', ');
  return (
    <Pressable
      onPress={() => onPress(entry)}
      style={({ pressed }) => [{ width }, pressed && { opacity: 0.7 }]}
      accessibilityRole={editing ? 'switch' : 'button'}
      aria-checked={editing ? inDeck : undefined}
      accessibilityLabel={`${name}${extras ? `, ${extras}` : ''}.${editing ? (inDeck ? ' Tap to take it out of your deck.' : ' Tap to put it in your deck.') : ' Details'}`}
    >
      <View pointerEvents="none">
        <CardWithBack card={entry.playing} width={card} back={entry.back} frame={frame} still />
        {inDeck || editing ? <CornerMark cardWidth={card} label={inDeck ? '✓' : '+'} on={inDeck} /> : null}
        <View style={[styles.footer, { width: card }]}>
          {entry.copies > 1 ? <Text style={styles.copies}>×{entry.copies}</Text> : null}
          {entry.world ? <Text style={styles.world}>✦</Text> : null}
        </View>
      </View>
    </Pressable>
  );
});

/** A card not found yet: a dashed outline where the card would sit, so it lines up with the cards around it. A tap opens its details. Memoized like OwnedTile. */
export const MissingTile = memo(function MissingTile({ card, width, back }: { card: PlayingCard; width: number; back?: string }) {
  const w = cardWidthIn(width);
  return (
    <Pressable
      onPress={() => openCard(card.id, card.variant!, back)}
      style={{ width, paddingTop: backPeek(w) }}
      accessibilityRole="button"
      accessibilityLabel={`${variantCardName(card.variant!, card)}, not found yet. Details`}
    >
      <CardSlot width={w} label={textGlyphs(cardLabel(card))} />
      <View style={{ height: FOOTER }} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  footer: { height: FOOTER, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4 },
  copies: { color: colors.gold, fontSize: 10, fontWeight: '900', fontVariant: ['tabular-nums'] },
  world: { color: colors.gold, fontSize: 10 },
});
