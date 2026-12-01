import { getUpgrade, type GameData, type HandTypeId } from '@/game';
import { colors, rarityColors, textGlyphs, radius } from '@/theme';
import { StyleSheet, Text, View } from 'react-native';

/** Combination values plus active special cards: the "rules on the table". */
export function HandGuide({
  data,
  upgrades,
  highlight,
  counts,
}: {
  data: GameData;
  upgrades: readonly string[];
  highlight?: HandTypeId | null;
  counts?: Partial<Record<HandTypeId, number>>;
}) {
  const hands = Object.values(data.hands).slice().reverse();
  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>COMBINATIONS</Text>
      {hands.map((h) => (
        <View key={h.id} style={[styles.row, highlight === h.id && styles.rowHi]}>
          <Text style={styles.name}>{h.name}</Text>
          {counts?.[h.id] ? <Text style={styles.count}>{counts[h.id]}×</Text> : null}
          <Text style={[styles.val, { color: colors.chips }]}>{h.chips}</Text>
          <Text style={styles.x}>×</Text>
          <Text style={[styles.val, { color: colors.mult }]}>{h.mult}</Text>
        </View>
      ))}
      <Text style={styles.note}>Cards add their value in chips: 2–10 face value, J Q K 10, A 11.</Text>
      {upgrades.length ? (
        <>
          <Text style={[styles.heading, { marginTop: 10 }]}>YOUR SPECIAL CARDS</Text>
          {upgrades.map((id, i) => {
            const u = getUpgrade(data, id);
            return (
              <View key={id} style={styles.upgrade}>
                <Text style={[styles.upgradeName, { color: rarityColors[u.rarity].edge }]}>
                  {i + 1}. {u.name}
                </Text>
                <Text style={styles.upgradeDesc}>{textGlyphs(u.description)}</Text>
              </View>
            );
          })}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 3 },
  heading: { color: colors.textMute, fontSize: 11, fontWeight: '900', letterSpacing: 1.5, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, paddingHorizontal: 8, borderRadius: radius },
  rowHi: { backgroundColor: colors.panelHi },
  name: { flex: 1, color: colors.text, fontWeight: '700', fontSize: 14 },
  count: { color: colors.textMute, fontSize: 12, fontWeight: '700', marginRight: 8 },
  val: { width: 34, textAlign: 'right', fontWeight: '900', fontSize: 14, fontVariant: ['tabular-nums'] },
  x: { color: colors.textMute, marginHorizontal: 4, fontWeight: '900' },
  note: { color: colors.textMute, fontSize: 12, marginTop: 6, lineHeight: 17 },
  upgrade: { paddingVertical: 4 },
  upgradeName: { fontWeight: '900', fontSize: 14 },
  upgradeDesc: { color: colors.textDim, fontSize: 13, lineHeight: 18 },
});
