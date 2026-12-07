/**
 * Daily pack pieces in the Art Deco style: the sealed pack (vintage casino
 * packaging: gold rules, a sunburst, the wordmark), the card back, and a card
 * that flips from its back to its face.
 */
import { colors, palette, radius, rarityColors, titleStyle } from '@/theme';
import type { Seal } from '@/collection/seals';
import { cardFromId, cardId, DEFAULT_GAME_DATA, getVariant, type PlayingCard, type Rarity } from '@/game';
import { loadGivenSeals, type OwnedCard } from '@/storage/collection';
import { openCard } from '@/utils/navigation';
import { memo, useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';
import { SAN_JUAN_MAP } from './backs/san-juan-map';
import { CardSeal } from './card-seal';
import { PlayingCardView } from './playing-card';
import { Burst } from './effects';
import { playSound } from '@/audio/sfx';
import { haptic } from '@/utils/haptics';

/** How long a card takes to turn over. */
export const FLIP_MS = 420;

const BIG: Rarity[] = ['epic', 'legendary'];

/** The haptic and sound for turning over a card of this rarity (a pack card, a mystery card). */
export function revealFeedback(rarity: Rarity): void {
  if (BIG.includes(rarity)) {
    haptic.big();
    playSound('clear');
  } else if (rarity === 'rare') {
    haptic.success();
    playSound('upgrade');
  } else {
    haptic.tap();
    playSound(rarity === 'uncommon' ? 'lucky' : 'select');
  }
}

/**
 * A card you were just given (it's in the collection), face-down until tapped
 * (with the reveal's haptic, sound and sparks), then sealed with what it adds
 * to the collection; a second tap opens its details. `above` and
 * `below` say what to show around it, before and after it's turned.
 */
export function RevealCard({
  card,
  width,
  above,
  below,
}: {
  card: OwnedCard;
  width: number;
  above?: (turned: boolean) => ReactNode;
  below?: (turned: boolean) => ReactNode;
}) {
  const [turned, setTurned] = useState(false);
  const [seal, setSeal] = useState<Seal | null>(null);
  // By the card's fields: a screen that reads its card again makes a new object for the same one.
  const { rank, suit, variant, back, unique } = card;
  useEffect(() => {
    let left = false;
    loadGivenSeals([{ rank, suit, variant, back, unique }]).then(([s]) => {
      if (!left) setSeal(s);
    });
    return () => {
      left = true;
    };
  }, [rank, suit, variant, back, unique]);
  const id = cardId(card.rank, card.suit);
  const rarity = getVariant(DEFAULT_GAME_DATA, card.variant).rarity;
  const turn = () => {
    if (turned) return openCard(id, card.variant, card.back);
    setTurned(true);
    revealFeedback(rarity);
  };
  return (
    <View style={styles.reveal}>
      {above?.(turned)}
      <View>
        <FlipCard card={cardFromId(id, card.variant)!} rarity={rarity} width={width} revealed={turned} back={card.back} onPress={turn} />
        {turned && seal ? <CardSeal seal={seal} spoken cardWidth={width} flat delay={FLIP_MS} /> : null}
        {turned ? <RevealBurst rarity={rarity} top={Math.round(width * 0.65)} /> : null}
      </View>
      {below?.(turned)}
    </View>
  );
}

/** Sparks from a card just turned over, bigger for epic and legendary; none for a common card. Place it over the card. */
export function RevealBurst({ rarity, top }: { rarity: Rarity; top: number }) {
  if (rarity === 'common') return null;
  const big = BIG.includes(rarity);
  return (
    <View pointerEvents="none" style={[styles.burst, { top }]}>
      <Burst count={big ? 30 : 14} distance={big ? 150 : 90} />
    </View>
  );
}

/** Rays of a sunburst from (cx, cy), fanning upwards. */
function Sunburst({ w, h, color }: { w: number; h: number; color: string }) {
  const rays = 17;
  const cx = w / 2;
  const cy = h * 0.92;
  const r = h * 0.95;
  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
      {Array.from({ length: rays }, (_, i) => {
        const a = Math.PI + (Math.PI * (i + 0.5)) / rays;
        return <Line key={i} x1={cx} y1={cy} x2={cx + Math.cos(a) * r} y2={cy + Math.sin(a) * r} stroke={color} strokeWidth={1} opacity={0.35} />;
      })}
      <Circle cx={cx} cy={cy} r={h * 0.16} stroke={color} strokeWidth={1.5} fill="none" opacity={0.7} />
      <Circle cx={cx} cy={cy} r={h * 0.11} stroke={color} strokeWidth={1} fill="none" opacity={0.5} />
    </Svg>
  );
}

export function SealedPack({ width, title, subtitle }: { width: number; title: string; subtitle: string }) {
  const height = Math.round(width * 1.45);
  return (
    <View style={[styles.pack, { width, height }]}>
      <Sunburst w={width} h={height} color={palette.brass} />
      <View style={[styles.rule, { top: 8, left: 8, right: 8, bottom: 8 }]} />
      <View style={[styles.rule, { top: 13, left: 13, right: 13, bottom: 13, opacity: 0.5 }]} />
      <Svg width={width} height={24} style={{ position: 'absolute', top: 22 }}>
        <Path d={`M${width / 2 - 34} 12 L${width / 2} 2 L${width / 2 + 34} 12 L${width / 2} 22 Z`} stroke={palette.brass} strokeWidth={1.2} fill="none" />
        <Path d={`M${width / 2 - 12} 12 L${width / 2} 7 L${width / 2 + 12} 12 L${width / 2} 17 Z`} fill={palette.brass} />
      </Svg>
      <Text style={styles.packBrand}>STACKED</Text>
      <Text style={styles.packTitle}>{title}</Text>
      <Text style={styles.packSub}>{subtitle}</Text>
    </View>
  );
}

/** The art's rules and insets are fixed sizes: below this width a back is drawn at it and scaled down. */
const MIN_BACK_ART = 30;

/**
 * A card back. `design` is a back cosmetic's id (src/cosmetics/catalog.ts); unknown ids draw the classic back.
 * Memoized: grids and filter chips draw many, and a back never changes.
 */
export const CardBack = memo(function CardBack({ width, design = 'back-classic' }: { width: number; design?: string }) {
  if (width >= MIN_BACK_ART) return <BackArt width={width} design={design} />;
  const height = Math.round(width * 1.4);
  return (
    <View style={{ width, height, overflow: 'hidden', borderRadius: Math.max(2, width * 0.12) }} pointerEvents="none">
      <View style={{ position: 'absolute', left: (width - MIN_BACK_ART) / 2, top: (height - MIN_BACK_ART * 1.4) / 2, transform: [{ scale: width / MIN_BACK_ART }] }}>
        <BackArt width={MIN_BACK_ART} design={design} />
      </View>
    </View>
  );
});

function BackArt({ width, design }: { width: number; design: string }) {
  if (design === 'back-deco') return <DecoBack width={width} />;
  if (design === 'back-dealer') return <DealerBack width={width} />;
  if (design === 'back-sanjuan') return <SanJuanBack width={width} />;
  if (design === 'back-street') return <StreetBack width={width} />;
  return <ClassicBack width={width} />;
}

/** Art Deco: a brass sunburst rising from a stepped arch, double rules, the monogram. */
function DecoBack({ width }: { width: number }) {
  const height = Math.round(width * 1.4);
  const w = width - 10;
  const h = height - 10;
  const cx = w / 2;
  const base = h * 0.72;
  const rays = 15;
  return (
    <View style={[styles.back, { width, height, borderRadius: Math.max(6, width * 0.12) }]}>
      <Svg width={w} height={h}>
        <Rect x={1} y={1} width={w - 2} height={h - 2} stroke={palette.brass} strokeWidth={1.2} fill="none" rx={4} />
        <Rect x={5} y={5} width={w - 10} height={h - 10} stroke={palette.brass} strokeWidth={0.6} fill="none" rx={2} opacity={0.7} />
        {Array.from({ length: rays }, (_, i) => {
          const a = Math.PI + (Math.PI * (i + 0.5)) / rays;
          const r = h * 0.62;
          return (
            <Path
              key={i}
              d={`M${cx} ${base} L${cx + Math.cos(a - 0.05) * r} ${base + Math.sin(a - 0.05) * r} L${cx + Math.cos(a + 0.05) * r} ${base + Math.sin(a + 0.05) * r} Z`}
              fill={palette.brass}
              opacity={i % 2 ? 0.22 : 0.4}
            />
          );
        })}
        {[0.3, 0.22, 0.14].map((k, i) => (
          <Path
            key={`arch${i}`}
            d={`M${cx - w * k} ${h - 8} L${cx - w * k} ${base - w * k * 0.4} Q${cx} ${base - w * k * 1.5} ${cx + w * k} ${base - w * k * 0.4} L${cx + w * k} ${h - 8}`}
            stroke={palette.brass}
            strokeWidth={1}
            fill="none"
            opacity={0.85 - i * 0.2}
          />
        ))}
      </Svg>
      <Text allowFontScaling={false} style={[styles.monogram, { fontSize: width * 0.3, position: 'absolute', top: height * 0.12 }]}>S</Text>
    </View>
  );
}

/** Dealer (earned only by sharing): a fan of three cards over a chip, brass on garnet. */
function DealerBack({ width }: { width: number }) {
  const height = Math.round(width * 1.4);
  const w = width - 10;
  const h = height - 10;
  const cx = w / 2;
  const cw = w * 0.34;
  const ch = cw * 1.4;
  const pivotY = h * 0.62;
  const chipY = h * 0.78;
  const chipR = w * 0.13;
  return (
    <View style={[styles.back, { width, height, borderRadius: Math.max(6, width * 0.12), backgroundColor: colors.dealerBack }]}>
      <Svg width={w} height={h}>
        <Rect x={1} y={1} width={w - 2} height={h - 2} stroke={palette.brass} strokeWidth={1.2} fill="none" rx={4} />
        <Rect x={4} y={4} width={w - 8} height={h - 8} stroke={palette.brass} strokeWidth={0.5} fill="none" rx={3} opacity={0.6} />
        {/* The middle card last, so it sits on top with the monogram. */}
        {[-24, 24, 0].map((a, i) => (
          <Rect
            key={a}
            x={cx - cw / 2}
            y={pivotY - ch}
            width={cw}
            height={ch}
            rx={cw * 0.12}
            fill={palette.garnet}
            stroke={palette.brass}
            strokeWidth={1}
            opacity={0.7 + i * 0.15}
            transform={`rotate(${a} ${cx} ${pivotY})`}
          />
        ))}
        <Circle cx={cx} cy={chipY} r={chipR} fill={palette.brass} />
        <Circle cx={cx} cy={chipY} r={chipR * 0.68} fill="none" stroke={colors.dealerBack} strokeWidth={chipR * 0.18} strokeDasharray={`${chipR * 0.5} ${chipR * 0.35}`} />
      </Svg>
      <Text allowFontScaling={false} style={[styles.monogram, { fontSize: width * 0.2, lineHeight: width * 0.24, top: 5 + pivotY - ch / 2 - width * 0.12 }]}>S</Text>
    </View>
  );
}

/**
 * San Juan Islands (only on raid rewards): a brass sea chart of the islands,
 * with latitude and longitude lines and a compass rose in Haro Strait's open water.
 */
// The coastlines are clipped to the chart's frame when generated (scripts/art/san-juan-map.py), so no clip path.
const SanJuanBack = memo(function SanJuanBack({ width }: { width: number }) {
  const height = Math.round(width * 1.4);
  const w = width - 10;
  const h = height - 10;
  const m = Math.max(3, w * 0.07);
  const label = h * 0.13;
  const mw = w - 2 * m;
  const s = mw / SAN_JUAN_MAP.width;
  const mh = SAN_JUAN_MAP.height * s;
  const top = m + Math.max(0, (h - 2 * m - label - mh) / 2);
  const line = 0.7 / s;
  return (
    <View style={[styles.back, { width, height, borderRadius: Math.max(6, width * 0.12), backgroundColor: colors.chartSea }]}>
      <Svg width={w} height={h}>
        <Rect x={1} y={1} width={w - 2} height={h - 2} stroke={palette.brass} strokeWidth={1.2} fill="none" rx={4} />
        <G transform={`translate(${m} ${top}) scale(${s})`}>
          <G>
            {SAN_JUAN_MAP.parallels.map((y) => (
              <Line key={`p${y}`} x1={0} y1={y} x2={SAN_JUAN_MAP.width} y2={y} stroke={palette.brass} strokeWidth={line * 0.6} opacity={0.3} strokeDasharray={`${2} ${2}`} />
            ))}
            {SAN_JUAN_MAP.meridians.map((x) => (
              <Line key={`m${x}`} x1={x} y1={0} x2={x} y2={SAN_JUAN_MAP.height} stroke={palette.brass} strokeWidth={line * 0.6} opacity={0.3} strokeDasharray={`${2} ${2}`} />
            ))}
            {SAN_JUAN_MAP.islands.map((d, i) => (
              <Path key={i} d={d} fill={palette.brass} fillOpacity={0.45} stroke={palette.brass} strokeWidth={line} strokeLinejoin="round" />
            ))}
            {/* Compass rose, in open water at the top right. */}
            <G transform="translate(88 14)">
              <Circle r={7} fill="none" stroke={palette.brass} strokeWidth={line} opacity={0.8} />
              <Path d="M0 -10 L1.8 -1.8 L10 0 L1.8 1.8 L0 10 L-1.8 1.8 L-10 0 L-1.8 -1.8 Z" fill={palette.brass} opacity={0.85} />
              <Path d="M0 -10 L1.8 -1.8 L0 0 Z" fill={colors.chartSea} />
            </G>
          </G>
          <Rect x={0} y={0} width={SAN_JUAN_MAP.width} height={SAN_JUAN_MAP.height} stroke={palette.brass} strokeWidth={line} fill="none" />
        </G>
      </Svg>
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.chartLabel, { fontSize: Math.max(5, width * 0.085), bottom: 5 + m * 0.6, letterSpacing: width * 0.02 }]}>
        SAN JUAN
      </Text>
    </View>
  );
});

/** Street plan: where each avenue and street runs, as fractions of the map, and the blocks that hold a card. */
const STREET_AVENUES = [0.16, 0.42, 0.7, 0.9];
const STREET_STREETS = [0.12, 0.3, 0.47, 0.64, 0.82];
const STREET_CARDS: [number, number, number][] = [
  // [avenue gap, street gap, tilt]
  [0, 1, -12],
  [1, 0, 8],
  [2, 2, -6],
  [1, 3, 14],
  [0, 3, 4],
  [2, 4, -10],
];

/**
 * Street (only on Street Deal rewards): a brass street plan seen from above, an
 * avenue cutting across it, cards lying face-down on a few of its blocks, and
 * a pin where you stood.
 */
const StreetBack = memo(function StreetBack({ width }: { width: number }) {
  const height = Math.round(width * 1.4);
  const w = width - 10;
  const h = height - 10;
  const m = Math.max(3, w * 0.07);
  const label = h * 0.13;
  const mw = w - 2 * m;
  const mh = h - 2 * m - label;
  const x = (f: number) => m + f * mw;
  const y = (f: number) => m + f * mh;
  const road = Math.max(0.8, w * 0.018);
  const cw = mw * 0.11;
  const pin = { x: x(STREET_AVENUES[1]), y: y(STREET_STREETS[2]) };
  return (
    <View style={[styles.back, { width, height, borderRadius: Math.max(6, width * 0.12), backgroundColor: colors.asphalt }]}>
      <Svg width={w} height={h}>
        <Rect x={1} y={1} width={w - 2} height={h - 2} stroke={palette.brass} strokeWidth={1.2} fill="none" rx={4} />
        <Rect x={m} y={m} width={mw} height={mh} stroke={palette.brass} strokeWidth={0.6} fill="none" opacity={0.6} />
        {STREET_AVENUES.map((f) => (
          <Line key={`a${f}`} x1={x(f)} y1={m} x2={x(f)} y2={m + mh} stroke={palette.brass} strokeWidth={road} opacity={0.55} />
        ))}
        {STREET_STREETS.map((f) => (
          <Line key={`s${f}`} x1={m} y1={y(f)} x2={m + mw} y2={y(f)} stroke={palette.brass} strokeWidth={road * 0.7} opacity={0.4} />
        ))}
        {/* The avenue that cuts across the grid. */}
        <Line x1={m} y1={y(0.95)} x2={m + mw} y2={y(0.04)} stroke={palette.brass} strokeWidth={road * 1.6} opacity={0.7} />
        {STREET_CARDS.map(([a, s, tilt]) => {
          const cx = (x(STREET_AVENUES[a]) + x(STREET_AVENUES[a + 1] ?? 1)) / 2;
          const cy = (y(STREET_STREETS[s]) + y(STREET_STREETS[s + 1] ?? 1)) / 2;
          return (
            <Rect
              key={`c${a}-${s}`}
              x={cx - cw / 2}
              y={cy - (cw * 1.4) / 2}
              width={cw}
              height={cw * 1.4}
              rx={cw * 0.15}
              fill={palette.garnet}
              stroke={palette.paleGold}
              strokeWidth={0.7}
              transform={`rotate(${tilt} ${cx} ${cy})`}
            />
          );
        })}
        <Circle cx={pin.x} cy={pin.y} r={mw * 0.07} fill="none" stroke={palette.paleGold} strokeWidth={0.8} opacity={0.6} />
        <Circle cx={pin.x} cy={pin.y} r={mw * 0.035} fill={palette.paleGold} />
      </Svg>
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.chartLabel, { fontSize: Math.max(5, width * 0.085), bottom: 5 + m * 0.6, letterSpacing: width * 0.02 }]}>
        STREET
      </Text>
    </View>
  );
});

function ClassicBack({ width }: { width: number }) {
  const height = Math.round(width * 1.4);
  const step = width / 4;
  return (
    <View style={[styles.back, { width, height, borderRadius: Math.max(6, width * 0.12) }]}>
      <Svg width={width - 10} height={height - 10}>
        <Rect x={1} y={1} width={width - 12} height={height - 12} stroke={palette.brass} strokeWidth={1} fill="none" rx={4} />
        {Array.from({ length: 6 }, (_, row) =>
          Array.from({ length: 4 }, (_, col) => {
            const x = step / 2 + col * step - 5;
            const y = step / 2 + row * step * 0.9;
            const d = step * 0.32;
            return <Path key={`${row}-${col}`} d={`M${x} ${y - d} L${x + d} ${y} L${x} ${y + d} L${x - d} ${y} Z`} stroke={palette.brass} strokeWidth={0.8} fill="none" opacity={0.55} />;
          }),
        )}
      </Svg>
      <Text allowFontScaling={false} style={[styles.monogram, { fontSize: width * 0.36 }]}>S</Text>
    </View>
  );
}

/** A card face-down until `revealed`, then it turns over (a quarter turn, swap faces, a quarter turn back). */
export function FlipCard({ card, rarity, width, revealed, onPress, back }: { card: PlayingCard; rarity: Rarity; width: number; revealed: boolean; onPress?: () => void; back?: string }) {
  const turn = useSharedValue(revealed ? 1 : 0);
  useEffect(() => {
    turn.value = withTiming(revealed ? 1 : 0, { duration: FLIP_MS, easing: Easing.inOut(Easing.cubic) });
  }, [revealed, turn]);
  const backStyle = useAnimatedStyle(() => ({
    opacity: turn.value < 0.5 ? 1 : 0,
    transform: [{ perspective: 600 }, { rotateY: `${interpolate(turn.value, [0, 0.5], [0, 90], 'clamp')}deg` }],
  }));
  const faceStyle = useAnimatedStyle(() => ({
    opacity: turn.value >= 0.5 ? 1 : 0,
    transform: [{ perspective: 600 }, { rotateY: `${interpolate(turn.value, [0.5, 1], [-90, 0], 'clamp')}deg` }],
  }));
  const glow = rarityColors[rarity].edge;
  const height = Math.round(width * 1.4);
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={revealed ? undefined : 'Turn over this card'}>
      <View style={{ width, height }}>
        <Animated.View style={[StyleSheet.absoluteFill, backStyle]}>
          <CardBack width={width} design={back} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, faceStyle, revealed && rarity !== 'common' ? { shadowColor: glow, shadowOpacity: 0.9, shadowRadius: 16 } : null]}>
          <PlayingCardView card={card} width={width} />
        </Animated.View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pack: {
    backgroundColor: colors.panel,
    borderRadius: radius,
    borderWidth: 2,
    borderColor: palette.brass,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 18,
  },
  rule: { position: 'absolute', borderWidth: 1, borderColor: palette.brass, borderRadius: 2 },
  packBrand: { color: palette.paleGold, fontSize: 30, letterSpacing: 4, ...titleStyle('black') },
  packTitle: { color: colors.text, fontSize: 18, marginTop: 6, ...titleStyle() },
  packSub: { color: colors.textDim, fontSize: 11, fontWeight: '900', letterSpacing: 2, marginTop: 6 },
  burst: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  reveal: { alignItems: 'center', gap: 8 },
  back: { backgroundColor: colors.bgDeep, borderWidth: 2, borderColor: palette.brass, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  monogram: { position: 'absolute', color: palette.brass, ...titleStyle('black') },
  chartLabel: { position: 'absolute', color: palette.brass, ...titleStyle('black') },
});
