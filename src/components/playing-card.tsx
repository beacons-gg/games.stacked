import type { FrameTier } from '@/cosmetics/catalog';
import { rankLabel, suitSymbol, type PlayingCard } from '@/game';
import { colors, suitColors, textGlyphs, variantStyles } from '@/theme';
import { Shimmer, StillSheen } from './effects';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { pop, settle } from './motion';

interface Props {
  card: PlayingCard;
  width: number;
  selected?: boolean;
  /** Order in which it was selected (scoring order), 1-based. */
  order?: number;
  dimmed?: boolean;
  /** Increment to make the card "pop" (when it scores). */
  pulse?: number;
  onPress?: () => void;
  disabled?: boolean;
  /** A milestone frame (5 copies ever: silver, 10: gold). Cosmetic only. */
  frame?: FrameTier | null;
}

/** The variant tag's font size: 14% of the card's width, capped so it fits on one line. Null below 6: the tag is then a plain bar. */
function tagFontSize(width: number, tag: string): number | null {
  // The face inside the 3px variant border and the tag's padding; a heavy capital is ~0.7em wide with its spacing.
  const fits = Math.floor((width - 14) / (tag.length * 0.7));
  const size = Math.min(Math.round(width * 0.14), fits);
  return size >= 6 ? size : null;
}

const FRAME_COLORS: Record<FrameTier, { ring: string; glow: string }> = {
  silver: { ring: '#D6DAE0', glow: 'rgba(214,218,224,0.7)' },
  gold: { ring: '#E9C46A', glow: 'rgba(233,196,106,0.9)' },
};

export function PlayingCardView({ card, width, selected, order, dimmed, pulse = 0, onPress, disabled, frame }: Props) {
  const height = Math.round(width * 1.4);
  const lift = useSharedValue(0);
  const scale = useSharedValue(1);

  useEffect(() => {
    lift.value = settle(selected ? -Math.round(height * 0.22) : 0);
  }, [selected, height, lift]);

  useEffect(() => {
    if (pulse > 0) scale.value = pop(1.1);
  }, [pulse, scale]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: lift.value }, { scale: scale.value }],
  }));

  const variant = card.variant ? variantStyles[card.variant] : undefined;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || !onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${variant ? `${variant.tag.toLowerCase()} ` : ''}${rankLabel(card.rank)} of ${card.suit}${selected ? ', selected' : ''}`}
      hitSlop={4}
    >
      <Animated.View style={[faceStyle(card, width, dimmed), selected && styles.selected, style]}>
        <Face card={card} width={width} frame={frame} order={order} />
      </Animated.View>
    </Pressable>
  );
}

/**
 * A card that never moves or takes a tap: no animation hooks, and its
 * variant's sheen held still. For grids that draw hundreds of cards (the
 * collection), where a moving card each would make the screen slow to open.
 */
export function StillCard({ card, width, dimmed, frame }: Pick<Props, 'card' | 'width' | 'dimmed' | 'frame'>) {
  return (
    <View style={[faceStyle(card, width, dimmed), styles.flat]} pointerEvents="none">
      <Face card={card} width={width} frame={frame} still />
    </View>
  );
}

function faceStyle(card: PlayingCard, width: number, dimmed?: boolean): StyleProp<ViewStyle> {
  const variant = card.variant ? variantStyles[card.variant] : undefined;
  return [
    styles.card,
    { width, height: Math.round(width * 1.4), borderRadius: Math.max(6, width * 0.12), opacity: dimmed ? 0.38 : 1 },
    variant && { paddingBottom: Math.max(8, Math.round(width * 0.2)) },
    variant && { borderColor: variant.edge, borderWidth: 3, shadowColor: variant.glow, shadowOpacity: 0.9, shadowRadius: 8 },
  ];
}

/** What's on a card's face: the sheen and tag of its variant, rank and suit, a frame, and its place in the selection. */
function Face({ card, width, frame, order, still }: { card: PlayingCard; width: number; frame?: FrameTier | null; order?: number; still?: boolean }) {
  const height = Math.round(width * 1.4);
  const color = suitColors[card.suit];
  const variant = card.variant ? variantStyles[card.variant] : undefined;
  const rankSize = Math.round(width * 0.42);
  const pipSize = Math.round(width * 0.5);
  const radius = Math.max(6, width * 0.12);
  return (
    <>
      {variant?.sheen ? (
        still ? (
          <StillSheen width={width} height={height} colors={variant.sheen} radius={radius} />
        ) : (
          <Shimmer width={width} height={height} colors={variant.sheen} radius={radius} />
        )
      ) : null}
      {variant ? <VariantTag tag={variant.tag} color={variant.edge} width={width} /> : null}
      <Text allowFontScaling={false} style={[styles.rank, { color, fontSize: rankSize, lineHeight: rankSize * 1.05 }]}>
        {rankLabel(card.rank)}
      </Text>
      <Text allowFontScaling={false} style={[styles.pip, { color, fontSize: pipSize, lineHeight: pipSize * 1.1 }]}>
        {textGlyphs(suitSymbol(card.suit))}
      </Text>
      {frame ? (
        <View
          pointerEvents="none"
          style={[
            styles.frame,
            {
              borderRadius: Math.max(8, width * 0.14),
              borderColor: FRAME_COLORS[frame].ring,
              shadowColor: FRAME_COLORS[frame].glow,
              borderWidth: frame === 'gold' ? 3 : 2,
            },
          ]}
        />
      ) : null}
      {order ? (
        <View style={styles.order}>
          <Text allowFontScaling={false} style={styles.orderText}>
            {order}
          </Text>
        </View>
      ) : null}
    </>
  );
}

function VariantTag({ tag, color, width }: { tag: string; color: string; width: number }) {
  const size = tagFontSize(width, tag);
  return (
    <View pointerEvents="none" style={styles.tagRow}>
      <View style={[size ? styles.tag : styles.tagBar, { backgroundColor: color }]}>
        {size ? (
          <Text allowFontScaling={false} numberOfLines={1} style={[styles.tagText, { fontSize: size }]}>
            {tag}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.cardFace,
    borderWidth: 2,
    borderColor: colors.cardEdge,
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingVertical: 2,
    shadowColor: colors.cardShadow,
    shadowOpacity: 0.6,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  // A still card in a grid of hundreds: no shadow, which costs an offscreen pass per card on iOS. The back behind it gives the depth.
  flat: { shadowOpacity: 0, elevation: 0 },
  selected: {
    borderColor: colors.gold,
    shadowColor: colors.gold,
    shadowOpacity: 0.55,
    shadowRadius: 10,
  },
  rank: { fontWeight: '900', letterSpacing: -1, includeFontPadding: false },
  pip: { fontWeight: '700', includeFontPadding: false },
  order: {
    position: 'absolute',
    top: -9,
    right: -7,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderText: { color: colors.bgDeep, fontSize: 11, fontWeight: '900' },
  frame: { position: 'absolute', top: -4, left: -4, right: -4, bottom: -4, shadowOpacity: 1, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
  // Spans the card so the tag is measured against its full width, then centres.
  tagRow: { position: 'absolute', bottom: 2, left: 0, right: 0, alignItems: 'center' },
  tag: { borderRadius: 4, paddingHorizontal: 3 },
  tagBar: { width: '45%', height: 3, borderRadius: 2, marginBottom: 1 },
  tagText: { color: colors.bgDeep, fontWeight: '900', letterSpacing: 0.5 },
});

/** A dashed card outline: an empty deck slot ("+") or a card not found yet ("7♥", "+12"). */
export function CardSlot({ width, label }: { width: number; label?: string }) {
  return (
    <View style={[slotStyles.slot, { width, height: Math.round(width * 1.4) }]}>
      <Text style={[slotStyles.text, { fontSize: Math.max(10, Math.round(width * 0.25)) }]}>{label ?? '?'}</Text>
    </View>
  );
}

const slotStyles = StyleSheet.create({
  slot: {
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.15)',
  },
  text: { color: colors.textMute, fontWeight: '800' },
});
