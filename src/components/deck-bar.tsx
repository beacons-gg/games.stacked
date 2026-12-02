import { backName, type FrameTier } from '@/cosmetics/catalog';
import { cardFromId, DEFAULT_GAME_DATA as data, type DeckVariants, type PlayingCard } from '@/game';
import { colors, radius } from '@/theme';
import { variantCardName } from '@/utils/names';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CardWithBack, CornerMark } from './card-with-back';
import { text } from './layout';
import { CardSlot } from './playing-card';
import { Panel } from './ui';

const SLOTS = data.rules.variantSlots;
const GAP = 8;

/** The slots' card width: five fill `inner` points (each with its back peeking out), at most `max`. */
export const deckCardWidth = (inner: number, max: number) => Math.min(max, Math.floor((inner - (SLOTS - 1) * GAP) / SLOTS / 1.2));

/** The deck's cards in slot order. */
export const deckSlots = (deck: DeckVariants) => Object.entries(deck).map(([card, variant]) => ({ card, variant, playing: cardFromId(card, variant)! }));

/** One deck slot: a card (with its back) or an empty "+". */
export function DeckSlot({ playing, back, width, frame, removable }: { playing: PlayingCard | null; back?: string; width: number; frame?: FrameTier | null; removable?: boolean }) {
  if (!playing) return <CardSlot width={Math.round(width * 1.2)} label="+" />;
  return (
    <View>
      <CardWithBack card={playing} width={width} back={back} frame={frame} />
      {removable ? <CornerMark cardWidth={width} label="×" /> : null}
    </View>
  );
}

/**
 * The Arcade deck at the top of the Collection: five slots and an Edit
 * button. In edit mode it stays pinned while the cards scroll under it; a
 * tap on a slot takes that card out, a tap on a card below puts it in.
 */
export function DeckBar({
  deck,
  backs,
  inner,
  frameOf,
  editing,
  status,
  canEdit,
  onToggleEdit,
  onSlot,
}: {
  deck: DeckVariants;
  backs: Record<string, string>;
  /** Width inside the panel. */
  inner: number;
  frameOf: (card: PlayingCard) => FrameTier | null;
  editing: boolean;
  /** What the last change did, in edit mode. */
  status: string | null;
  /** There are cards to put in. */
  canEdit: boolean;
  onToggleEdit: () => void;
  onSlot: (card: string, variant: string) => void;
}) {
  const slots = deckSlots(deck);
  const w = deckCardWidth(inner, editing ? 52 : 64);
  return (
    <Panel style={[styles.panel, editing && { borderColor: colors.gold }]}>
      <View style={styles.head}>
        <Text style={[text.kicker, { flex: 1 }]}>
          YOUR ARCADE DECK <Text style={styles.count}>{`${slots.length}/${SLOTS}`}</Text>
        </Text>
        {canEdit ? (
          <Pressable
            onPress={onToggleEdit}
            accessibilityRole="button"
            accessibilityLabel={editing ? 'Done editing your deck' : 'Edit your deck'}
            hitSlop={8}
            style={({ pressed }) => [styles.edit, editing && styles.editOn, pressed && { opacity: 0.7 }]}
          >
            <Text style={[styles.editText, editing && { color: colors.bgDeep }]}>{editing ? 'DONE' : 'EDIT'}</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.slots}>
        {Array.from({ length: SLOTS }, (_, i) => {
          const s = slots[i];
          if (!s) return <DeckSlot key={`empty-${i}`} playing={null} width={w} />;
          const name = `${variantCardName(s.variant, s.playing)}, ${backName(backs[s.card])} back`;
          return (
            <Pressable
              key={s.card}
              onPress={() => onSlot(s.card, s.variant)}
              accessibilityRole="button"
              accessibilityLabel={editing ? `${name}. Take it out of your deck` : `${name}, in your deck. Details`}
              style={({ pressed }) => pressed && { opacity: 0.7 }}
            >
              <DeckSlot playing={s.playing} back={backs[s.card]} width={w} frame={frameOf(s.playing)} removable={editing} />
            </Pressable>
          );
        })}
      </View>
      {editing ? (
        <Text style={styles.status} numberOfLines={2} accessibilityLiveRegion="polite">
          {status ?? 'Tap a card below to put it in. Tap a slot to take it out.'}
        </Text>
      ) : !canEdit ? (
        <Text style={text.small}>Cards you find in packs, objectives and the World go here: up to five play in every Arcade run.</Text>
      ) : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  count: { color: colors.textMute, letterSpacing: 0.5, fontVariant: ['tabular-nums'] },
  edit: { borderWidth: 1, borderColor: colors.line, borderRadius: radius, paddingHorizontal: 12, paddingVertical: 5 },
  editOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  editText: { color: colors.gold, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  slots: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  status: { color: colors.gold, fontSize: 12, fontWeight: '700', lineHeight: 17, minHeight: 34 },
});
