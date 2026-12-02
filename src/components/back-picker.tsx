import type { BackSummary } from '@/collection/browse';
import { backName } from '@/cosmetics/catalog';
import { colors, formatScore, radius } from '@/theme';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { text } from './layout';
import { CardBack } from './pack';
import { Chip } from './chips';
import { Sheet, sheetInner } from './sheet';

const COLS = 4;
const GAP = 8;

/**
 * Choose which card back the Collection shows: a sheet with every back as a
 * card you can actually see, its name, and how many you've found with it.
 * Backs you have come first, then the rest from common to rarest, and the
 * grid scrolls, so it holds as many backs as the catalog grows to.
 */
function BackPicker({
  visible,
  value,
  backs,
  onPick,
  onClose,
}: {
  visible: boolean;
  /** The chosen back, or null for every back. */
  value: string | null;
  backs: BackSummary[];
  onPick: (back: string | null) => void;
  onClose: () => void;
}) {
  const { width } = useWindowDimensions();
  const tile = Math.floor((sheetInner(width) - GAP * (COLS - 1)) / COLS);
  const art = Math.min(44, tile - 16);
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text style={text.kicker}>CARD BACKS</Text>
      <Text style={text.heading} accessibilityRole="header">
        Show cards with…
      </Text>
      <View style={styles.grid}>
        <Option width={tile} on={value === null} label="Any back" detail="every set" onPress={() => onPick(null)}>
          <View style={[styles.any, { width: art, height: Math.round(art * 1.4) }]}>
            <Text style={styles.anyText}>ALL</Text>
          </View>
        </Option>
        {backs.map((b) => (
          <Option
            key={b.back.id}
            width={tile}
            on={value === b.back.id}
            dim={!b.have}
            label={b.back.name}
            detail={`${formatScore(b.have)}/${formatScore(b.total)}`}
            onPress={() => onPick(b.back.id)}
          >
            <CardBack width={art} design={b.back.id} />
          </Option>
        ))}
      </View>
    </Sheet>
  );
}

function Option({
  width,
  on,
  dim,
  label,
  detail,
  onPress,
  children,
}: {
  width: number;
  on: boolean;
  dim?: boolean;
  label: string;
  detail: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      aria-checked={on}
      accessibilityLabel={`${label}, ${detail}${dim ? ', none found yet' : ''}`}
      style={({ pressed }) => [styles.option, { width }, on && styles.optionOn, pressed && { opacity: 0.7 }]}
    >
      <View style={dim && { opacity: 0.4 }}>{children}</View>
      <Text style={[styles.name, on && { color: colors.gold }]} numberOfLines={2}>
        {label}
      </Text>
      <Text style={styles.detail}>{detail}</Text>
    </Pressable>
  );
}

/**
 * The Collection's back filter: a chip with the chosen back that opens the
 * picker. It holds the picker's open state, so opening it doesn't re-render
 * the screen's card grids.
 */
export function BackFilter({ value, backs, onPick }: { value: string | null; backs: BackSummary[]; onPick: (back: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const name = value ? backName(value) : 'Any back';
  return (
    <>
      <Chip
        role="button"
        on={value !== null}
        label={name}
        before={value ? <CardBack width={12} design={value} /> : null}
        after="▾"
        a11yLabel={`Card back: ${name}. Choose a back`}
        onPress={() => setOpen(true)}
      />
      <BackPicker
        visible={open}
        value={value}
        backs={backs}
        onPick={(b) => {
          onPick(b);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  option: { alignItems: 'center', gap: 3, paddingVertical: 8, borderRadius: radius, borderWidth: 1, borderColor: 'transparent' },
  optionOn: { borderColor: colors.gold, backgroundColor: colors.panelHi },
  name: { color: colors.text, fontSize: 11, fontWeight: '800', textAlign: 'center', lineHeight: 14 },
  detail: { color: colors.textMute, fontSize: 10, fontWeight: '700', fontVariant: ['tabular-nums'] },
  any: { borderRadius: 6, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  anyText: { color: colors.textDim, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
});
