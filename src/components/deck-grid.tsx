/**
 * What's left to draw this round: every card in a suits × ranks grid, so a
 * player can see at a glance which cards are still in the deck, which are in
 * their hand, and which are gone (played, discarded or shattered). Each round
 * deals a fresh deck, so the grid fills up again at the start of a round.
 */
import { cardId, cardPlaces, rankLabel, RANKS, suitSymbol, SUITS, type CardPlace, type RunState } from '@/game';
import { colors, radius, suitColors, textGlyphs, variantStyles } from '@/theme';
import { variantCardName } from '@/utils/names';
import { memo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

/** High cards first, like the hand sorted by rank. */
const COLUMNS = RANKS.slice().reverse();
const LABEL_W = 46;
const GAP = 3;

/** Memoized: the run screen re-renders on every scoring step, but the deck only changes when the run does. */
export const DeckGrid = memo(function DeckGrid({ run, width }: { run: Pick<RunState, 'drawPile' | 'hand' | 'shattered' | 'deckVariants'>; width: number }) {
  const places = cardPlaces(run);
  const cell = Math.max(14, Math.min(28, Math.floor((width - LABEL_W - GAP * COLUMNS.length) / COLUMNS.length)));
  const count: Record<CardPlace, number> = { deck: 0, hand: 0, used: 0, shattered: 0 };
  for (const p of Object.values(places)) count[p]++;
  const left = (ids: string[]) => ids.filter((id) => places[id] === 'deck').length;
  const special = run.drawPile.filter((c) => c.variant);

  return (
    <View style={styles.wrap}>
      <Text style={styles.summary}>
        <Text style={styles.big}>{count.deck}</Text> left to draw · {count.hand} in your hand · {count.used} played or discarded
        {count.shattered ? ` · ${count.shattered} shattered` : ''}
      </Text>

      <View>
        {/* Ranks, with how many of each are left to draw */}
        <View style={styles.row}>
          <View style={{ width: LABEL_W }} />
          {COLUMNS.map((rank) => {
            const n = left(SUITS.map((s) => cardId(rank, s)));
            return (
              <View key={rank} style={[styles.head, { width: cell }]}>
                <Text style={styles.rank}>{rankLabel(rank)}</Text>
                <Text style={[styles.headCount, !n && styles.none]}>{n}</Text>
              </View>
            );
          })}
        </View>

        {/* One row per suit */}
        {SUITS.map((suit) => {
          const ids = COLUMNS.map((r) => cardId(r, suit));
          const still = COLUMNS.filter((r) => places[cardId(r, suit)] === 'deck').map(rankLabel);
          const n = still.length;
          return (
            <View
              key={suit}
              style={styles.row}
              accessible
              accessibilityLabel={`${suit}: ${n} left to draw${n ? `, ${still.join(', ')}` : ''}`}
            >
              <View style={[styles.label, { width: LABEL_W }]}>
                <View style={styles.suitChip}>
                  <Text style={[styles.suit, { color: suitColors[suit] }]}>{textGlyphs(suitSymbol(suit))}</Text>
                </View>
                <Text style={[styles.rowCount, !n && styles.none]}>{n}</Text>
              </View>
              {ids.map((id, i) => (
                <Cell key={id} place={places[id]} label={rankLabel(COLUMNS[i])} suit={suit} variant={run.deckVariants[id]} size={cell} />
              ))}
            </View>
          );
        })}
      </View>

      <View style={styles.legend}>
        <Legend label="to draw">
          <View style={[styles.swatch, styles.inDeck]} />
        </Legend>
        <Legend label="in your hand">
          <View style={[styles.swatch, styles.inHand]} />
        </Legend>
        <Legend label="gone this round">
          <View style={[styles.swatch, styles.gone]} />
        </Legend>
      </View>

      {special.length ? (
        <Text style={styles.special}>
          <Text style={styles.specialHead}>Still to draw: </Text>
          {special.map((c, i) => (
            <Text key={c.id} style={{ color: variantStyles[c.variant!]?.edge ?? colors.gold }}>
              {i ? ', ' : ''}
              {variantCardName(c.variant!, c)}
            </Text>
          ))}
        </Text>
      ) : null}
    </View>
  );
});

function Cell({ place, label, suit, variant, size }: { place: CardPlace; label: string; suit: (typeof SUITS)[number]; variant?: string; size: number }) {
  const box = { width: size, height: Math.round(size * 1.3) };
  // A special card still to draw keeps its variant's edge colour.
  const edge = place === 'deck' && variant ? (variantStyles[variant]?.edge ?? colors.gold) : null;
  const shown = place === 'deck' || place === 'hand';
  return (
    <View style={[styles.cell, place === 'deck' ? styles.inDeck : place === 'hand' ? styles.inHand : styles.gone, box, edge ? { borderColor: edge, borderWidth: 2 } : null]}>
      {shown ? (
        <Text style={[styles.cellText, { color: place === 'deck' ? suitColors[suit] : colors.textDim }]} numberOfLines={1} adjustsFontSizeToFit>
          {label}
        </Text>
      ) : place === 'shattered' ? (
        <Text style={styles.shattered}>✕</Text>
      ) : null}
    </View>
  );
}

function Legend({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.legendItem}>
      {children}
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  summary: { color: colors.textDim, fontSize: 13, lineHeight: 18 },
  big: { color: colors.text, fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: GAP, marginBottom: GAP },
  head: { alignItems: 'center', paddingBottom: 2 },
  rank: { color: colors.textDim, fontSize: 12, fontWeight: '900' },
  headCount: { color: colors.text, fontSize: 12, fontWeight: '900', fontVariant: ['tabular-nums'] },
  none: { color: colors.textMute, opacity: 0.5 },
  label: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  suitChip: { width: 20, height: 20, borderRadius: radius, backgroundColor: colors.cardFace, alignItems: 'center', justifyContent: 'center' },
  suit: { fontSize: 14, lineHeight: 17, fontWeight: '900' },
  rowCount: { color: colors.text, fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] },
  cell: { borderRadius: radius, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  inDeck: { backgroundColor: colors.cardFace, borderColor: colors.cardEdge },
  inHand: { borderColor: colors.textMute },
  gone: { backgroundColor: colors.bgDeep },
  cellText: { fontSize: 11, fontWeight: '900', paddingHorizontal: 1 },
  shattered: { color: colors.textMute, fontSize: 10, fontWeight: '900' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 12, height: 15, borderRadius: radius - 1, borderWidth: 1, borderColor: 'transparent' },
  legendText: { color: colors.textMute, fontSize: 12 },
  special: { color: colors.textDim, fontSize: 13, lineHeight: 18 },
  specialHead: { color: colors.textMute, fontWeight: '800' },
});
