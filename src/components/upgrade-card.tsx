import { NEW_SEAL } from '@/collection/seals';
import { getUpgrade, type GameData, type UpgradeDefinition } from '@/game';
import { scoringView, type ScoringAnimation } from '@/hooks/use-scoring';
import { colors, rarityColors, textGlyphs, radius } from '@/theme';
import { CardSeal } from './card-seal';
import { FloatingPopup, Ring } from './effects';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { pop } from './motion';
import { stepColor, stepShort } from './score-table';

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

/** An empty special-card slot. `star`: one that's found on the map (a ★ block in Street Deal). */
export function EmptyUpgradeSlot({ size, star }: { size: number; star?: boolean }) {
  return (
    <View style={[styles.chip, styles.empty, star && styles.emptyStar, { width: size, height: size * 1.25 }]}>
      {star ? <Text style={styles.star}>★</Text> : null}
    </View>
  );
}

/**
 * The special cards in play, in their slots: each one pops and floats what it
 * did as a hand scores, and a tap shows its rule for a few seconds. Under the
 * row, the rule, or `idle` when none is shown. Runs and Street Deal share it.
 */
export function SpecialCardRow({
  data,
  upgrades,
  scoring,
  size,
  idle,
  star,
  infoHeight = 36,
}: {
  data: GameData;
  upgrades: string[];
  scoring: ScoringAnimation | null;
  size: number;
  idle?: ReactNode;
  /** Empty slots marked ★ (found on the map). */
  star?: boolean;
  infoHeight?: number;
}) {
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => setFocus(null), 4000);
    return () => clearTimeout(t);
  }, [focus]);
  const { step, done } = scoringView(scoring);
  // A special card that just triggered floats what it did above itself.
  const popup = (id: string) => {
    if (!scoring || !step || step.source !== id || done) return null;
    const text = stepShort(step);
    return text ? { text, color: stepColor(step), key: scoring.step } : null;
  };
  const pulse = (id: string) => (scoring ? scoring.result.steps.slice(0, scoring.step + 1).filter((s) => s.source === id).length : 0);
  const focused = focus ? getUpgrade(data, focus) : null;
  return (
    <>
      <View style={styles.row}>
        {Array.from({ length: data.rules.maxUpgrades }, (_, i) => {
          const id = upgrades[i];
          return id ? (
            <UpgradeChip
              key={id}
              upgrade={getUpgrade(data, id)}
              size={size}
              popup={popup(id)}
              pulse={pulse(id)}
              active={step?.source === id || focus === id}
              onPress={() => setFocus(focus === id ? null : id)}
            />
          ) : (
            <EmptyUpgradeSlot key={`empty-${i}`} size={size} star={star} />
          );
        })}
      </View>
      <View style={[styles.info, { minHeight: infoHeight }]}>
        {focused ? (
          <Animated.Text entering={FadeIn} exiting={FadeOut} style={styles.infoText}>
            <Text style={{ color: rarityColors[focused.rarity].edge, fontWeight: '900' }}>{focused.name}: </Text>
            {textGlyphs(focused.description)}
          </Animated.Text>
        ) : (
          idle
        )}
      </View>
    </>
  );
}

/** Large card used when choosing an upgrade and in the collection. */
export function UpgradeCard({
  upgrade,
  onPress,
  compact,
  hidden,
  fresh,
}: {
  upgrade: UpgradeDefinition;
  onPress?: () => void;
  compact?: boolean;
  /** Not discovered yet: show rarity only. */
  hidden?: boolean;
  /** Never met before: sealed NEW, once the offer's cards are in. */
  fresh?: boolean;
}) {
  const r = rarityColors[upgrade.rarity];
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={hidden ? `Undiscovered ${r.label} card` : `${upgrade.name}, ${r.label}. ${upgrade.description}${fresh ? ' New to you.' : ''}`}
      style={({ pressed }) => [
        styles.big,
        compact && styles.bigCompact,
        { backgroundColor: r.bg, borderColor: r.edge, transform: [{ scale: pressed ? 0.97 : 1 }] },
      ]}
    >
      {fresh ? <CardSeal seal={NEW_SEAL} cardWidth={58} flat delay={450} /> : null}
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
  emptyStar: { borderColor: colors.gold, opacity: 0.45 },
  star: { color: colors.gold, fontSize: 16 },
  row: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  info: { justifyContent: 'center', paddingTop: 4 },
  infoText: { color: colors.textDim, fontSize: 13, textAlign: 'center', lineHeight: 18 },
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
