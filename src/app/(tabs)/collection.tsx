/**
 * The collection: your Arcade deck at the top (Edit to change it), then every
 * card variant you've found, filtered by view and card back, and the special
 * cards you've met. Each back's set of a variant is its own thing to complete
 * (a full Art Deco Foil deck is 52 cards): every variant shows the sets
 * you've started, and the Sets view lists them all, closest to complete
 * first. Backs are chosen in a picker, so the screen holds as many backs as
 * the catalog grows to. Tap any card for its details; in edit mode a tap puts
 * it in the deck or takes it out. Challenges always bring their own deck.
 */
import { backSummaries, flatView, startedSets, variantCells, type CollectionView, type GridCell, type SetProgress } from '@/collection/browse';
import { collectibleCount, countSpares, groupCollection, inDeck, variantSize, type CollectionEntry } from '@/collection/deck';
import { BackFilter } from '@/components/back-picker';
import { ChipRow, Tabs, type ChipOption } from '@/components/chips';
import { MissingTile, OwnedTile, tileWidth } from '@/components/collection-tile';
import { DeckBar } from '@/components/deck-bar';
import { DeckSwapSheet } from '@/components/deck-swap';
import { HelpButton, HelpPart } from '@/components/help';
import { COLUMN, Screen, SCREEN_PAD, text } from '@/components/layout';
import { CardBack } from '@/components/pack';
import { SpecialCards, specialCount } from '@/components/special-cards';
import { Button, Panel, PANEL_INSET } from '@/components/ui';
import { backName, DEFAULT_BACK } from '@/cosmetics/catalog';
import { cardFromId, DEFAULT_GAME_DATA as data, getVariant, RARITY_ORDER, type VariantDefinition } from '@/game';
import { useArcadeDeck } from '@/hooks/use-arcade-deck';
import { useProgressive } from '@/hooks/use-progressive';
import { loadProfile, type Profile } from '@/storage/saves';
import { colors, formatScore, rarityColors } from '@/theme';
import { haptic } from '@/utils/haptics';
import { variantCardName } from '@/utils/names';
import { openCard } from '@/utils/navigation';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

const variantsByRarity = [...data.variants].sort((a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity));
const GAP = 8;
/** How many of a variant's started sets show under it before a "+N" that shows the rest (with styles.cell's width, three and the "+N" fit a 360pt phone). */
const SETS_SHOWN = 3;

export default function Collection() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [tab, setTab] = useState<'cards' | 'special'>('cards');
  const [view, setView] = useState<CollectionView>('owned');
  /** The chosen card back, or null for every back. */
  const [back, setBack] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const { owned, deck, backs: deckBacks, frameOf, toggle: toggleCopy, sheet } = useArcadeDeck({
    onSwapped: (c) => setStatus(`${variantCardName(c.variant, cardFromId(c.card)!)} swapped in.`),
  });

  useFocusEffect(
    useCallback(() => {
      loadProfile().then(setProfile);
    }, []),
  );

  const entries = useMemo(() => groupCollection(data, owned ?? []), [owned]);
  const spares = countSpares(entries);
  const sets = useMemo(() => startedSets(data, entries), [entries]);
  const setsByVariant = useMemo(() => {
    const by = new Map<string, SetProgress[]>();
    for (const s of sets) (by.get(s.variant) ?? by.set(s.variant, []).get(s.variant)!).push(s);
    return by;
  }, [sets]);
  const backList = useMemo(() => backSummaries(data, entries), [entries]);
  const seen = new Set(profile?.seenUpgrades ?? []);
  const picked = new Set(profile?.pickedUpgrades ?? []);

  const { width } = useWindowDimensions();
  const inner = Math.min(width - SCREEN_PAD * 2, COLUMN) - PANEL_INSET * 2;
  const tile = tileWidth(inner, GAP);

  const toggle = (e: Pick<CollectionEntry, 'card' | 'variant' | 'back'>) => {
    const change = toggleCopy(e);
    if (change === 'full') return;
    const name = variantCardName(e.variant, cardFromId(e.card)!);
    setStatus(change === 'removed' ? `${name} is out.` : change === 'replaced' ? `${name} (${backName(e.back)}) took its card’s slot.` : `${name} is in.`);
  };

  // One stable handler for every tile (they're memoized), reading the latest state.
  const tapEntryRef = useRef<(e: CollectionEntry) => void>(() => {});
  useEffect(() => {
    tapEntryRef.current = (e) => (editing ? toggle(e) : openCard(e.card, e.variant, e.back));
  });
  const tapEntry = useCallback((e: CollectionEntry) => tapEntryRef.current(e), []);
  const tapSlot = (card: string, variant: string) => {
    const copyBack = deckBacks[card] ?? DEFAULT_BACK;
    return editing ? toggle({ card, variant, back: copyBack }) : openCard(card, variant, copyBack);
  };

  const toggleEdit = () => {
    haptic.tap();
    setStatus(null);
    if (!editing) setTab('cards');
    setEditing(!editing);
  };

  const ownedTile = (e: CollectionEntry) => (
    <OwnedTile
      key={`${e.card}:${e.variant}:${e.back}`}
      entry={e}
      width={tile}
      frame={frameOf(e.playing)}
      inDeck={inDeck(deck, deckBacks, e)}
      editing={editing}
      onPress={tapEntry}
    />
  );

  const viewOptions: ChipOption<CollectionView>[] = [
    { id: 'owned', label: 'Owned' },
    { id: 'newest', label: 'Newest' },
    ...(spares ? [{ id: 'spares' as const, label: 'Spares', count: spares }] : []),
    // Edit mode is for the cards themselves: Sets and All's gaps would open other things mid-edit.
    ...(editing
      ? []
      : [
          { id: 'sets' as const, label: 'Sets' },
          { id: 'all' as const, label: 'All' },
        ]),
  ];
  // A view that isn't offered (the last spare dropped, or Sets and All while editing) shows Owned.
  const shown = viewOptions.some((o) => o.id === view) ? view : 'owned';
  const flat = useMemo(() => (shown === 'newest' || shown === 'spares' ? flatView(entries, shown, back) : null), [entries, shown, back]);
  const chosen = back ? backList.find((b) => b.back.id === back) : null;
  const totals = chosen ?? { have: entries.length, total: collectibleCount(data) };

  /** A variant's cards (one back, or every back), with outlines for the gaps in All: in a variant's panel and an open set. */
  const cardGrid: CardGrid = (cells, setBack) =>
    cells.length ? (
      <View style={styles.grid}>
        {cells.map((c) =>
          c.kind === 'owned' ? ownedTile(c.entry) : <MissingTile key={c.card.id} card={c.card} width={tile} back={setBack ?? undefined} />,
        )}
      </View>
    ) : null;

  return (
    <Screen
      tab
      kicker="YOUR CARDS"
      title="Collection"
      right={<CollectionHelp />}
      pinned={editing}
      sticky={
        <DeckBar
          deck={deck}
          backs={deckBacks}
          inner={inner}
          frameOf={frameOf}
          editing={editing}
          status={status}
          canEdit={entries.length > 0}
          onToggleEdit={toggleEdit}
          onSlot={tapSlot}
        />
      }
    >
      <Tabs
        options={[
          { id: 'cards', label: 'CARD VARIANTS', detail: `${formatScore(entries.length)} found` },
          { id: 'special', label: 'BONUS CARDS', detail: specialCount(seen) },
        ]}
        value={tab}
        onChange={(t) => {
          if (t === 'special') setEditing(false);
          setTab(t);
        }}
      />

      {tab === 'special' ? (
        <SpecialCards seen={seen} picked={picked} />
      ) : !entries.length ? (
        <Text style={text.body}>No card variants yet. Open your daily pack, finish objectives, or win cards in the World.</Text>
      ) : (
        <>
          <View style={styles.filters}>
            <ChipRow label="Show" options={viewOptions} value={shown} onChange={setView} />
            <View style={styles.backRow}>
              <BackFilter value={back} backs={backList} onPick={setBack} />
              <Text style={text.count}>
                {formatScore(totals.have)} of {formatScore(totals.total)} found
              </Text>
            </View>
            {/* A back with nothing found yet: how to get it. */}
            {chosen && !chosen.have ? <Text style={text.small}>{chosen.back.description}</Text> : null}
          </View>

          {shown === 'sets' ? (
            <SetList sets={back ? sets.filter((s) => s.back === back) : sets} entries={entries} cardGrid={cardGrid} />
          ) : flat ? (
            <Panel style={styles.gap}>
              {shown === 'spares' ? <Button label="Drop a spare on the map" sublabel="a player near you can win it" variant="secondary" onPress={() => router.push('/drop')} /> : null}
              {flat.length ? <FlatGrid entries={flat} viewKey={`${shown}:${back}`} tile={ownedTile} /> : <Text style={text.small}>Nothing here with this back yet.</Text>}
            </Panel>
          ) : (
            <VariantSets
              entries={entries}
              setsByVariant={setsByVariant}
              back={back}
              all={shown === 'all'}
              open={open}
              onOpen={setOpen}
              onBack={(b) => setBack(b === back ? null : b)}
              cardGrid={cardGrid}
            />
          )}
        </>
      )}

      <DeckSwapSheet {...sheet} />
    </Screen>
  );
}

/** One panel per variant, rarest first: the sets started, then its cards. */
function VariantSets({
  entries,
  setsByVariant,
  back,
  all,
  open,
  onOpen,
  onBack,
  cardGrid,
}: {
  entries: CollectionEntry[];
  /** Each variant's started sets, closest to complete first. */
  setsByVariant: Map<string, SetProgress[]>;
  back: string | null;
  /** Every card with gaps, one variant open at a time; otherwise only what's owned. */
  all: boolean;
  open: string | null;
  onOpen: (v: string | null) => void;
  onBack: (back: string) => void;
  cardGrid: CardGrid;
}) {
  // Each panel's cells, and how many cells come before it on the screen.
  const { panels, total } = useMemo(() => {
    const list: { v: VariantDefinition; owned: boolean; expanded: boolean; cells: GridCell[]; start: number }[] = [];
    let start = 0;
    for (const v of variantsByRarity) {
      const owned = entries.some((e) => e.variant === v.id);
      if (!all && !entries.some((e) => e.variant === v.id && (!back || e.back === back))) continue;
      const expanded = !all || open === v.id;
      const cells = expanded ? variantCells(data, entries, v.id, back, all) : [];
      list.push({ v, owned, expanded, cells, start });
      start += cells.length;
    }
    return { panels: list, total: start };
  }, [entries, back, all, open]);
  // Every panel's cards in one budget: the top panels draw first, the rest over the next frames.
  const budget = useProgressive(`${back}:${all}:${open}`, total);
  if (!panels.length) return <Text style={text.small}>{back ? `No ${backName(back)} cards yet.` : 'No cards yet.'}</Text>;
  return (
    <>
      {panels.map(({ v, owned, expanded, cells, start }) => {
        const drawn = cells.slice(0, Math.max(0, budget - start));
        return (
          <Panel key={v.id} style={[styles.gap, { borderColor: owned ? rarityColors[v.rarity].edge : colors.line }]}>
            <VariantHead variant={v} expanded={expanded} onToggle={all ? () => onOpen(open === v.id ? null : v.id) : undefined} />
            <VariantProgress variant={v.id} sets={setsByVariant.get(v.id) ?? []} back={back} onBack={onBack} />
            {expanded ? cardGrid(drawn, back) : null}
          </Panel>
        );
      })}
    </>
  );
}

/** Draws a grid of a variant's cells (with one back, or every back). */
type CardGrid = (cells: GridCell[], back: string | null) => ReactNode;

/** Newest and Spares: one flat grid, its top drawn first and the rest over the next frames (only this grid redraws as it fills). */
function FlatGrid({ entries, viewKey, tile }: { entries: CollectionEntry[]; viewKey: string; tile: (e: CollectionEntry) => ReactNode }) {
  const shown = useProgressive(viewKey, entries.length);
  return <View style={styles.grid}>{entries.slice(0, shown).map(tile)}</View>;
}

function VariantHead({ variant, expanded, onToggle }: { variant: VariantDefinition; expanded: boolean; onToggle?: () => void }) {
  const r = rarityColors[variant.rarity];
  const body = (
    <View style={styles.head}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={styles.title}>
          {variant.name} <Text style={[styles.rarity, { color: r.edge }]}>{r.label.toUpperCase()}</Text>
        </Text>
        <Text style={text.small}>{variant.description}</Text>
      </View>
      {onToggle ? <Text style={styles.chevron}>{expanded ? '⌃' : '⌄'}</Text> : null}
    </View>
  );
  return onToggle ? (
    <Pressable onPress={onToggle} accessibilityRole="button" aria-expanded={expanded} accessibilityLabel={`${variant.name}: ${expanded ? 'hide' : 'show'} every card`}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

/**
 * Under a variant: with a back chosen, that set's bar; otherwise the sets
 * started, closest to complete first: three, and a "+N" that shows the rest.
 * A tap on a set shows only that back (and again shows every back).
 */
function VariantProgress({ variant, sets, back, onBack }: { variant: string; sets: SetProgress[]; back: string | null; onBack: (b: string) => void }) {
  const [more, setMore] = useState(false);
  if (back) {
    const set = sets.find((s) => s.back === back) ?? { variant, back, have: 0, total: variantSize(data, variant) };
    return <SetBar set={set} label={backName(back)} hint="Show every back" onPress={() => onBack(back)} />;
  }
  if (!sets.length) return null;
  const hidden = sets.length - SETS_SHOWN;
  return (
    <View style={styles.cells}>
      {(more ? sets : sets.slice(0, SETS_SHOWN)).map((s) => (
        <View key={s.back} style={styles.cell}>
          <SetBar set={s} label={backName(s.back)} compact hint="Show only this back" onPress={() => onBack(s.back)} />
        </View>
      ))}
      {hidden > 0 ? (
        <Pressable
          onPress={() => setMore(!more)}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={more ? 'Show fewer sets' : `Show ${hidden} more sets`}
          style={styles.more}
        >
          <Text style={styles.moreText}>{more ? 'less' : `+${hidden}`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * One set's progress: the back's swatch and a name, the count, and a bar.
 * Compact (three to a row under a variant): the name gets the whole first
 * line, so backs stay told apart by name as their number grows.
 */
function SetBar({ set, label, compact, hint, onPress }: { set: SetProgress; label: string; compact?: boolean; hint: string; onPress: () => void }) {
  const count = <Text style={[styles.setCount, set.have === set.total && { color: colors.gold }]}>{`${set.have}/${set.total}`}</Text>;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      accessibilityRole="button"
      accessibilityLabel={`${setName(set)}: ${set.have} of ${set.total}. ${hint}`}
      style={styles.setBar}
    >
      <View style={styles.setTop}>
        <CardBack width={compact ? 10 : 14} design={set.back} />
        <Text style={[styles.setLabel, compact && styles.setLabelCompact]} numberOfLines={1}>
          {label}
        </Text>
        {compact ? null : count}
      </View>
      <View style={styles.setTop}>
        <View style={styles.bar}>
          <View style={[styles.barFill, { width: `${(set.have / set.total) * 100}%` }]} />
        </View>
        {compact ? count : null}
      </View>
    </Pressable>
  );
}

/** "Art Deco Foil". */
const setName = (s: SetProgress) => `${backName(s.back)} ${getVariant(data, s.variant).name}`;

/** The Sets view: every set started, closest to complete first. A tap opens a set in place: its cards, gaps and all. */
function SetList({ sets, entries, cardGrid }: { sets: SetProgress[]; entries: CollectionEntry[]; cardGrid: CardGrid }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!sets.length) return <Text style={text.small}>No sets started yet.</Text>;
  return (
    <Panel style={styles.gap}>
      {sets.map((s) => {
        const key = `${s.variant}:${s.back}`;
        return (
          <View key={key} style={styles.gap}>
            <SetBar set={s} label={setName(s)} hint={open === key ? 'Hide its cards' : 'Show its cards'} onPress={() => setOpen(open === key ? null : key)} />
            {open === key ? cardGrid(variantCells(data, entries, s.variant, s.back, true), s.back) : null}
          </View>
        );
      })}
    </Panel>
  );
}

function CollectionHelp() {
  return (
    <HelpButton title="Your collection">
      <HelpPart title="YOUR ARCADE DECK">
        Up to five card variants play in every Arcade run, each in the place of its plain card. Tap Edit, then tap cards to put them in or take them out. Challenges bring their own
        deck.
      </HelpPart>
      <HelpPart title="CARD BACKS">
        Every copy has a back, peeking out behind the card, and each back is its own card to collect: a full Art Deco Foil set is 52 cards. Under each variant, the bars show the
        sets you’ve started; Sets lists them all, closest to complete first. Tap a set there to see its cards and what’s missing.
      </HelpPart>
      <HelpPart title="✦ WORLD CARDS">World cards follow your Beacon identity to any device. The rest stay on this one.</HelpPart>
      <HelpPart title="FRAMES">Collect 5 copies of a card for a silver frame, 10 for gold. Dropping spares never takes a frame away.</HelpPart>
      <HelpPart title="SPARES">Extra copies you can drop in a stack on the map, for a player near you to win.</HelpPart>
    </HelpButton>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 10 },
  filters: { gap: 8 },
  backRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: colors.text, fontSize: 17, fontWeight: '900' },
  rarity: { fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  chevron: { color: colors.gold, fontSize: 20, fontWeight: '900', paddingHorizontal: 4 },
  cells: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  cell: { width: '26%' },
  more: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  moreText: { color: colors.gold, fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  setBar: { gap: 4 },
  setTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  setLabel: { flex: 1, color: colors.text, fontSize: 13, fontWeight: '800' },
  setLabelCompact: { color: colors.textDim, fontSize: 11 },
  setCount: { color: colors.textDim, fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  bar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(0,0,0,0.35)', overflow: 'hidden' },
  barFill: { height: 3, backgroundColor: colors.gold },
});
