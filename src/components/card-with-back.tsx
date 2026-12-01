import { DEFAULT_BACK, type FrameTier } from '@/cosmetics/catalog';
import type { PlayingCard } from '@/game';
import { StyleSheet, View } from 'react-native';
import { CardBack } from './pack';
import { PlayingCardView } from './playing-card';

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
  onPress,
}: {
  card: PlayingCard;
  width: number;
  back?: string;
  frame?: FrameTier | null;
  dimmed?: boolean;
  onPress?: () => void;
}) {
  const peek = Math.max(6, Math.round(width * 0.2));
  const height = Math.round(width * 1.4);
  return (
    <View style={{ width: width + peek, height: height + peek }}>
      <View style={[StyleSheet.absoluteFill, { left: peek, bottom: peek, opacity: dimmed ? 0.38 : 1 }]} pointerEvents="none">
        <CardBack width={width} design={back ?? DEFAULT_BACK} />
      </View>
      <View style={{ position: 'absolute', left: 0, top: peek }}>
        <PlayingCardView card={card} width={width} frame={frame} dimmed={dimmed} onPress={onPress} />
      </View>
    </View>
  );
}

