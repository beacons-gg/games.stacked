import { describeSeal, type Seal } from '@/collection/seals';
import { colors, frameColors, palette } from '@/theme';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay } from 'react-native-reanimated';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { settle } from './motion';
import { backPeek } from './playing-card';

/** The seal is drawn on a 28 × 28 board: a sunburst edge around a disc. */
const BOARD = 28;
const C = BOARD / 2;
const RAYS = 16;
const BURST = `${Array.from({ length: RAYS * 2 }, (_, i) => {
  const a = (Math.PI * i) / RAYS - Math.PI / 2;
  const r = i % 2 ? 11.2 : 13.2;
  return `${i ? 'L' : 'M'}${(C + Math.cos(a) * r).toFixed(2)} ${(C + Math.sin(a) * r).toFixed(2)}`;
}).join(' ')} Z`;

interface Look {
  fill: string;
  disc: string;
  edge: string;
  ink: string;
}
const LOOKS: Record<'new' | 'back' | 'have' | 'last' | 'silver' | 'gold', Look> = {
  new: { fill: palette.brass, disc: palette.paleGold, edge: palette.paleGold, ink: colors.bgDeep },
  back: { fill: colors.panel, disc: colors.panel, edge: palette.brass, ink: palette.paleGold },
  have: { fill: colors.bg, disc: colors.bg, edge: colors.line, ink: colors.textDim },
  last: { fill: palette.garnet, disc: palette.garnet, edge: palette.rose, ink: palette.cream },
  silver: { fill: colors.bgDeep, disc: frameColors.silver.ring, edge: frameColors.silver.ring, ink: colors.bgDeep },
  gold: { fill: colors.bgDeep, disc: frameColors.gold.ring, edge: frameColors.gold.ring, ink: colors.bgDeep },
};

/** What the seals mean, for the help of a screen where the player picks by them. */
export const SEAL_HELP =
  'NEW: you don’t have this card. A card and a plus: you have it, but not with this back. ×2: you have two just like it. 5TH or 10TH: this copy earns the silver or gold frame.';

/** What's written on it; a new back is drawn instead. */
function sealText({ kind, copies, frame }: Seal): string | null {
  if (kind === 'back') return null;
  if (kind === 'frame') return `${frame!.nth}TH`;
  return kind === 'have' ? `×${copies}` : kind.toUpperCase();
}

/**
 * A sunburst seal hanging off a card's top-left corner, clear of the back that
 * peeks out top right: what the card means for the player's collection
 * (src/collection/seals.ts), and nothing else. Place it after the card, in a
 * view the card's size. `delay` stamps it on after that many ms; without it
 * the seal is just there (grids of many).
 */
export function CardSeal({
  seal,
  spoken,
  cardWidth,
  flat,
  delay,
}: {
  seal: Seal;
  /** Read out by screen readers. Leave out where the card's own label or the text beside it says the same. */
  spoken?: boolean;
  cardWidth: number;
  /** The card has no back peeking out behind it. */
  flat?: boolean;
  delay?: number;
}) {
  const written = sealText(seal);
  const long = !!written && written.length > 3;
  // A card you have is the quiet case: a smaller seal. Four letters need a bigger one to stay readable.
  const size = Math.round(BOARD * Math.max(0.93, Math.min(1.35, cardWidth / 50)) * (seal.kind === 'have' ? 0.8 : long ? 1.12 : 1));
  const look = LOOKS[seal.kind === 'frame' ? seal.frame!.tier : seal.kind];
  const art = (
    <>
      <Svg width={size} height={size} viewBox={`0 0 ${BOARD} ${BOARD}`}>
        {/* Its shadow on the card. */}
        <Circle cx={C + 0.6} cy={C + 1.4} r={12.2} fill={colors.cardShadow} opacity={0.3} />
        <Path d={BURST} fill={look.fill} stroke={look.edge} strokeWidth={0.9} strokeLinejoin="round" />
        <Circle cx={C} cy={C} r={9.8} fill={look.disc} stroke={look.ink} strokeWidth={0.6} strokeOpacity={0.5} />
        {seal.kind === 'back' ? (
          <G>
            <Rect x={7.6} y={8.6} width={7.6} height={10.8} rx={1.2} fill={colors.bgDeep} stroke={look.ink} strokeWidth={1} />
            <Path d="M11.4 11.2 L13.2 14 L11.4 16.8 L9.6 14 Z" fill={palette.brass} />
            <Path d="M19 11.4 V16.6 M16.4 14 H21.6" stroke={look.ink} strokeWidth={1.6} />
          </G>
        ) : null}
      </Svg>
      {written ? (
        <Text allowFontScaling={false} numberOfLines={1} style={[styles.text, { color: look.ink, lineHeight: size, fontSize: size * (long ? 0.25 : written.length < 3 ? 0.4 : 0.27) }]}>
          {written}
        </Text>
      ) : null}
    </>
  );
  return (
    <View
      pointerEvents="none"
      accessible={!!spoken}
      accessibilityRole={spoken ? 'image' : undefined}
      accessibilityLabel={spoken ? describeSeal(seal) : undefined}
      aria-hidden={!spoken}
      style={[styles.seal, { width: size, height: size, left: -size * 0.42, top: (flat ? 0 : backPeek(cardWidth)) - size * 0.56 }]}
    >
      {delay === undefined ? art : <Stamped delay={delay}>{art}</Stamped>}
    </View>
  );
}

/** Comes down onto the card like a stamp. Shared values, not a layout animation: those can leave a view invisible on Android. */
function Stamped({ delay, children }: { delay: number; children: ReactNode }) {
  const down = useSharedValue(0);
  useEffect(() => {
    down.value = withDelay(delay, settle(1, 200));
  }, [delay, down]);
  const style = useAnimatedStyle(() => ({ opacity: down.value, transform: [{ scale: 1.9 - 0.9 * down.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  // Above the card's own shadow on Android, where elevation decides what's on top.
  seal: { position: 'absolute', zIndex: 5, elevation: 5, transform: [{ rotate: '-10deg' }] },
  text: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontWeight: '900', includeFontPadding: false },
});
