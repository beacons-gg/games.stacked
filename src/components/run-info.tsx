/**
 * The run's Details sheet: what's left in the deck, the hand values with how
 * often each was played, and the selected cards' score step by step. Opened
 * from the Details button under the hand or by tapping the draw pile, always
 * on the Deck tab.
 */
import { DeckGrid } from '@/components/deck-grid';
import { HandBreakdown } from '@/components/hand-breakdown';
import { HandGuide } from '@/components/hand-guide';
import { Button } from '@/components/ui';
import type { GameData, RunState } from '@/game';
import { colors, radius } from '@/theme';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

/** As wide as the board column. */
const MAX_SHEET = 560;

type Tab = 'deck' | 'hands' | 'breakdown';

export function RunInfoSheet({
  data,
  run,
  selected,
  onClose,
  width,
}: {
  data: GameData;
  run: RunState;
  /** The selected cards, for the breakdown. */
  selected: readonly string[];
  onClose: () => void;
  /** The sheet's inner width, for the deck grid. */
  width: number;
}) {
  // Mounted each time it opens, so it always opens on the deck.
  const [tab, setTab] = useState<Tab>('deck');
  const tabs: { id: Tab; label: string }[] = [
    { id: 'deck', label: `DECK · ${run.drawPile.length}` },
    { id: 'hands', label: 'HANDS' },
    { id: 'breakdown', label: 'BREAKDOWN' },
  ];
  return (
    <View style={styles.backdrop}>
      {/* Tapping outside closes; the sheet is a sibling so taps and screen readers reach its content. */}
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      <Animated.View entering={FadeInDown.duration(200)} style={styles.sheet}>
        <View style={styles.tabs} accessibilityRole="tablist">
          {tabs.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              style={[styles.tab, tab === t.id && styles.tabOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t.id }}
            >
              <Text style={[styles.tabText, tab === t.id && styles.tabTextOn]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
        <ScrollView>
          {tab === 'deck' ? (
            <DeckGrid run={run} width={width} />
          ) : tab === 'breakdown' ? (
            <HandBreakdown data={data} run={run} selected={selected} />
          ) : (
            <HandGuide data={data} upgrades={run.upgrades} counts={run.stats.handTypeCounts} />
          )}
        </ScrollView>
        <Button label="Close" variant="secondary" onPress={onClose} style={{ marginTop: 12 }} />
      </Animated.View>
    </View>
  );
}

/** The Details button under the hand that opens the sheet. */
export function RunInfoButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel="Details: deck, hands and score breakdown" style={styles.pill}>
      <Text style={styles.pillText}>DETAILS</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.scrimLight, justifyContent: 'flex-end', zIndex: 5 },
  sheet: { width: '100%', maxWidth: MAX_SHEET, alignSelf: 'center', backgroundColor: colors.panel, borderTopLeftRadius: radius, borderTopRightRadius: radius, padding: 16, maxHeight: '85%', gap: 14 },
  tabs: { flexDirection: 'row', backgroundColor: colors.bgDeep, borderRadius: radius, padding: 3 },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: radius },
  tabOn: { backgroundColor: colors.panelHi },
  tabText: { color: colors.textMute, fontSize: 12, fontWeight: '900', letterSpacing: 1.5 },
  tabTextOn: { color: colors.text },
  pill: { borderWidth: 1, borderColor: colors.line, borderRadius: radius, paddingHorizontal: 12, paddingVertical: 4 },
  pillText: { color: colors.textDim, fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
});
