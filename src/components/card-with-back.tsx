import { DEFAULT_BACK, type FrameTier } from '@/cosmetics/catalog';
import type { PlayingCard } from '@/game';
import { colors } from '@/theme';
import { StyleSheet, Text, View } from 'react-native';
import { CardBack } from './pack';
import { PlayingCardView, StillCard } from './playing-card';

/** How far the back peeks out (right, and above) behind a card `width` wide. */
export const backPeek = (width: number) => Math.max(6, Math.round(width * 0.2));

/** The card's width when it and its peeking back fill `outer` points. */
export const cardWidthIn = (outer: number) => Math.floor(outer / 1.2);

/**
 * A card with its back peeking out behind it, top right, so a grid shows
 * which back each copy has (an Art Deco Foil 7♥ and a Classic one are two
 * different cards). A Classic back peeks too, so every card reads the same.
 */
export function CardWithBack({
  card,
  width,
  back,
  frame,
  dimmed,
  still,
  onPress,
}: {
  card: PlayingCard;
  width: number;
  back?: string;
  frame?: FrameTier | null;
  dimmed?: boolean;
  /** A grid of many: the card doesn't animate (StillCard) and takes no tap of its own. */
  still?: boolean;
  onPress?: () => void;
}) {
  const peek = backPeek(width);
  const height = Math.round(width * 1.4);
  return (
    <View style={{ width: width + peek, height: height + peek }}>
      <View style={[StyleSheet.absoluteFill, { left: peek, bottom: peek, opacity: dimmed ? 0.38 : 1 }]} pointerEvents="none">
        <CardBack width={width} design={back ?? DEFAULT_BACK} />
      </View>
      <View style={{ position: 'absolute', left: 0, top: peek }}>
        {still ? (
          <StillCard card={card} width={width} frame={frame} dimmed={dimmed} />
        ) : (
          <PlayingCardView card={card} width={width} frame={frame} dimmed={dimmed} onPress={onPress} />
        )}
      </View>
    </View>
  );
}


/** A round mark on the top-left corner of a CardWithBack `cardWidth` wide: ✓ in the deck, + to add, × to take out. */
export function CornerMark({ cardWidth, label, on }: { cardWidth: number; label: '✓' | '+' | '×'; on?: boolean }) {
  return (
    <View style={[styles.mark, { top: backPeek(cardWidth) - 7 }, on && styles.markOn]} pointerEvents="none">
      <Text style={[styles.markText, on && { color: colors.bgDeep }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    position: 'absolute',
    left: -5,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.bgDeep,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markOn: { backgroundColor: colors.gold, borderColor: colors.goldEdge },
  markText: { color: colors.text, fontSize: 11, fontWeight: '900', lineHeight: 14 },
});
