import type { UpgradeDefinition } from '@/game';
import { colors, rarityColors, textGlyphs, radius } from '@/theme';
import { FloatingPopup, Ring } from './effects';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { pop } from './motion';

/** Small chip shown in the active-upgrades row. */
export function UpgradeChip({
  upgrade,
  size,
  pulse = 0,
  active,
  onPress,
  popup,
}: {
  upgrade: UpgradeDefinition;
  size: number;
  pulse?: number;
  active?: boolean;
  onPress?: () => void;
  /** What this special card just did, floated above it ("+3 Mult", "×3"). */
  popup?: { text: string; color: string; key: number } | null;
}) {
  const scale = useSharedValue(1);
  useEffect(() => {
    if (pulse > 0) scale.value = pop(1.12);
  }, [pulse, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const r = rarityColors[upgrade.rarity];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${upgrade.name}: ${upgrade.description}`}>
      {popup ? <Ring key={`ring-${popup.key}`} color={popup.color} size={size * 1.3} /> : null}
      <Animated.View
        style={[
          styles.chip,
          { width: size, height: size * 1.25, backgroundColor: r.bg, borderColor: active ? colors.text : r.edge },
          style,
        ]}
      >
        <Text style={[styles.chipIcon, { fontSize: size * 0.38 }]} numberOfLines={1} adjustsFontSizeToFit>
          {textGlyphs(upgrade.icon)}
        </Text>
        <Text style={styles.chipName} numberOfLines={1} adjustsFontSizeToFit>
          {upgrade.name}
        </Text>
      </Animated.View>
      {/* Starts over the chip itself so it never floats into the score panel above. */}
      {popup ? <FloatingPopup key={popup.key} text={popup.text} color={popup.color} size={13} top={size * 0.55} /> : null}
    </Pressable>
  );
}

export function EmptyUpgradeSlot({ size }: { size: number }) {
  return <View style={[styles.chip, styles.empty, { width: size, height: size * 1.25 }]} />;
}

/** Large card used when choosing an upgrade and in the collection. */
export function UpgradeCard({
  upgrade,
  onPress,
  compact,
  hidden,
}: {
  upgrade: UpgradeDefinition;
  onPress?: () => void;
  compact?: boolean;
  /** Not discovered yet: show rarity only. */
  hidden?: boolean;
}) {
  const r = rarityColors[upgrade.rarity];
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={hidden ? `Undiscovered ${r.label} card` : `${upgrade.name}, ${r.label}. ${upgrade.description}`}
      style={({ pressed }) => [
        styles.big,
        compact && styles.bigCompact,
        { backgroundColor: r.bg, borderColor: r.edge, transform: [{ scale: pressed ? 0.97 : 1 }] },
      ]}
    >
      <View style={[styles.iconWrap, { borderColor: r.edge }]}>
        <Text style={styles.bigIcon} adjustsFontSizeToFit numberOfLines={1}>
          {hidden ? '?' : textGlyphs(upgrade.icon)}
        </Text>
      </View>
      <View style={styles.bigBody}>
        <Text style={[styles.rarity, { color: r.edge }]}>{r.label.toUpperCase()}</Text>
        <Text style={styles.bigName}>{hidden ? '???' : upgrade.name}</Text>
        <Text style={styles.bigDesc}>{hidden ? 'Not discovered yet. Keep playing.' : textGlyphs(upgrade.description)}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderRadius: radius,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  empty: { borderStyle: 'dashed', borderColor: colors.line, backgroundColor: 'transparent' },
  chipIcon: { color: colors.text, fontWeight: '900' },
  chipName: { color: colors.text, fontSize: 9, fontWeight: '800', marginTop: 2, maxWidth: '100%' },
  big: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderWidth: 2,
    borderRadius: radius,
    padding: 14,
  },
  bigCompact: { padding: 10, gap: 10 },
  iconWrap: {
    width: 58,
    height: 72,
    borderRadius: radius,
    borderWidth: 2,
    backgroundColor: 'rgba(0,0,0,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bigIcon: { color: colors.text, fontSize: 28, fontWeight: '900' },
  bigBody: { flex: 1, gap: 2 },
  rarity: { fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  bigName: { color: colors.text, fontSize: 19, fontWeight: '900' },
  bigDesc: { color: colors.textDim, fontSize: 14, lineHeight: 19 },
});
