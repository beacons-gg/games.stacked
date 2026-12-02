import { DEFAULT_GAME_DATA as data, RARITY_ORDER } from '@/game';
import { colors, radius, rarityColors } from '@/theme';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { text } from './layout';
import { UpgradeCard, UpgradeChip } from './upgrade-card';

const SIZE = 52;

/**
 * Every special card as a small chip, by rarity: the ones met show their
 * icon and name, the rest a "?". A tap shows the whole card above the grid.
 */
export function SpecialCards({ seen, picked }: { seen: Set<string>; picked: Set<string> }) {
  const [open, setOpen] = useState<string | null>(null);
  const chosen = data.upgrades.find((u) => u.id === open);
  return (
    <View style={styles.wrap}>
      <Text style={text.small}>Offered after each round you clear in a run. They change how every hand scores.</Text>
      {chosen ? (
        <View style={styles.gap}>
          <UpgradeCard upgrade={chosen} compact onPress={() => setOpen(null)} />
          <Text style={text.small}>{picked.has(chosen.id) ? 'You’ve played with it.' : 'Met, not played with yet.'}</Text>
        </View>
      ) : null}
      {RARITY_ORDER.map((rarity) => {
        const ups = data.upgrades.filter((u) => u.rarity === rarity);
        if (!ups.length) return null;
        const r = rarityColors[rarity];
        return (
          <View key={rarity} style={styles.gap}>
            <Text style={[text.kicker, { color: r.edge }]}>{r.label.toUpperCase()}</Text>
            <View style={styles.grid}>
              {ups.map((u) =>
                seen.has(u.id) ? (
                  <UpgradeChip key={u.id} upgrade={u} size={SIZE} active={open === u.id} onPress={() => setOpen(open === u.id ? null : u.id)} />
                ) : (
                  <View key={u.id} style={[styles.hidden, { borderColor: r.edge }]} accessible accessibilityLabel={`Undiscovered ${r.label} special card`}>
                    <Text style={styles.q}>?</Text>
                  </View>
                ),
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** "3 of 15 met". */
export const specialCount = (seen: Set<string>) => `${data.upgrades.filter((u) => seen.has(u.id)).length} of ${data.upgrades.length} met`;

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  gap: { gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  hidden: { width: SIZE, height: SIZE * 1.25, borderRadius: radius, borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', opacity: 0.6 },
  q: { color: colors.textMute, fontSize: 20, fontWeight: '900' },
});
