/**
 * The collection: your Arcade deck at the top (Edit to change it), then every
 * card variant you've found, filtered by view and card back, and the special
 * cards you've met. Each back's set of a variant is its own thing to complete
 * (a full Art Deco Foil deck is 52 cards), so every variant shows how far
 * each back's set is. Tap any card for its details; in edit mode a tap puts
 * it in the deck or takes it out. Challenges always bring their own deck.
 */
import { backProgress, flatView, setTotals, variantCells, type CollectionView } from '@/collection/browse';
import { countSpares, groupCollection, inDeck, type CollectionEntry } from '@/collection/deck';
import { ChipRow, Tabs, type ChipOption } from '@/components/chips';
import { MissingTile, OwnedTile, tileWidth } from '@/components/collection-tile';
import { DeckBar } from '@/components/deck-bar';
import { DeckSwapSheet } from '@/components/deck-swap';
import { HelpButton, HelpPart } from '@/components/help';
import { COLUMN, Screen, SCREEN_PAD, SectionLabel, text } from '@/components/layout';
import { CardBack } from '@/components/pack';
import { SpecialCards, specialCount } from '@/components/special-cards';
import { Button, Panel, PANEL_INSET } from '@/components/ui';
import { BACKS, backName, DEFAULT_BACK } from '@/cosmetics/catalog';
import { cardFromId, DEFAULT_GAME_DATA as data, type VariantDefinition } from '@/game';
import { useArcadeDeck } from '@/hooks/use-arcade-deck';
import { loadProfile, type Profile } from '@/storage/saves';
import { colors, formatScore, RARITY_ORDER, rarityColors } from '@/theme';
import { haptic } from '@/utils/haptics';
import { variantCardName } from '@/utils/names';
import { openCard } from '@/utils/navigation';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

const variantsByRarity = [...data.variants].sort((a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity));
const GAP = 8;
const ANY = 'any';
const BACK_OPTIONS: ChipOption<string>[] = [{ id: ANY, label: 'Any back' }, ...BACKS.map((b) => ({ id: b.id, label: b.name, icon: <CardBack width={11} design={b.id} /> }))];

export default function Collection() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [tab, setTab] = useState<'cards' | 'special'>('cards');
  const [view, setView] = useState<CollectionView>('owned');
  const [back, setBack] = useState<string>(ANY);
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
  const backFilter = back === ANY ? null : back;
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
    // Edit mode is for cards you own: All's gaps would open details mid-edit.
    ...(editing ? [] : [{ id: 'all' as const, label: 'All cards' }]),
  ];
  // A view that isn't offered (the last spare dropped, or All while editing) shows Owned.
  const shown = viewOptions.some((o) => o.id === view) ? view : 'owned';
  const totals = setTotals(data, entries, backFilter);
  const flat = shown === 'newest' || shown === 'spares' ? flatView(entries, shown, backFilter) : null;

  return (
    <Screen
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
          { id: 'special', label: 'SPECIAL CARDS', detail: specialCount(seen) },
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
            <ChipRow label="Card back" options={BACK_OPTIONS} value={back} onChange={setBack} />
          </View>

          {flat ? (
            <Panel style={styles.gap}>
              {shown === 'spares' ? <Button label="Drop a spare on the map" sublabel="a player near you can win it" variant="secondary" onPress={() => router.push('/drop')} /> : null}
              {flat.length ? <View style={styles.grid}>{flat.map(ownedTile)}</View> : <Text style={text.small}>Nothing here with this back yet.</Text>}
            </Panel>
          ) : (
            <>
              <SectionLabel style={{ marginTop: 0 }} right={`${formatScore(totals.have)} of ${formatScore(totals.total)} found`}>
                {backFilter ? `${backName(backFilter).toUpperCase()} SETS` : 'EVERY BACK'}
              </SectionLabel>
              <VariantSets
                entries={entries}
                back={backFilter}
                all={shown === 'all'}
                open={open}
                onOpen={setOpen}
                onBack={(b) => setBack(b === back ? ANY : b)}
                tile={tile}
                ownedTile={ownedTile}
              />
            </>
          )}
        </>
      )}

      <DeckSwapSheet {...sheet} />
    </Screen>
  );
}

/** One panel per variant, rarest first: each back's progress, then its cards. */
function VariantSets({
  entries,
  back,
  all,
  open,
  onOpen,
  onBack,
  tile,
  ownedTile,
}: {
  entries: CollectionEntry[];
  back: string | null;
  /** Every card with gaps, one variant open at a time; otherwise only what's owned. */
  all: boolean;
  open: string | null;
  onOpen: (v: string | null) => void;
  onBack: (back: string) => void;
  tile: number;
  ownedTile: (e: CollectionEntry) => ReactNode;
}) {
  const shown = variantsByRarity.filter((v) => all || entries.some((e) => e.variant === v.id && (!back || e.back === back)));
  if (!shown.length) return <Text style={text.small}>No {back ? backName(back) : ''} cards yet.</Text>;
  return (
    <>
      {shown.map((v) => {
        const expanded = !all || open === v.id;
        const cells = expanded ? variantCells(data, entries, v.id, back, all) : [];
        return (
          <Panel key={v.id} style={[styles.gap, { borderColor: entries.some((e) => e.variant === v.id) ? rarityColors[v.rarity].edge : colors.line }]}>
            <VariantHead variant={v} expanded={expanded} onToggle={all ? () => onOpen(open === v.id ? null : v.id) : undefined} />
            <BackSets entries={entries} variant={v.id} back={back} onBack={onBack} />
            {cells.length ? (
              <View style={styles.grid}>
                {cells.map((c) =>
                  c.kind === 'owned' ? ownedTile(c.entry) : <MissingTile key={c.card.id} card={c.card} width={tile} onPress={() => openCard(c.card.id, v.id, back ?? undefined)} />,
                )}
              </View>
            ) : null}
          </Panel>
        );
      })}
    </>
  );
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

/** How far each back's set of a variant is: a swatch, a count and a bar. A tap shows that set. */
function BackSets({ entries, variant, back, onBack }: { entries: CollectionEntry[]; variant: string; back: string | null; onBack: (b: string) => void }) {
  return (
    <View style={styles.sets}>
      {backProgress(data, entries, variant).map((p) => {
        const on = back === p.back;
        return (
          <Pressable
            key={p.back}
            onPress={() => onBack(p.back)}
            hitSlop={{ top: 6, bottom: 6 }}
            accessibilityRole="button"
            accessibilityLabel={`${backName(p.back)} back: ${p.have} of ${p.total}.${on ? ' Showing every back' : ' Show this set'}`}
            style={[styles.set, back !== null && !on && { opacity: 0.45 }]}
          >
            <View style={styles.setTop}>
              <CardBack width={10} design={p.back} />
              <Text style={[styles.setCount, p.have === p.total && { color: colors.gold }]}>
                {p.have}/{p.total}
              </Text>
            </View>
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${(p.have / p.total) * 100}%` }, on && { backgroundColor: colors.goldEdge }]} />
            </View>
          </Pressable>
        );
      })}
    </View>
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
        Every copy has a back, peeking out behind the card, and each back is its own card to collect: a full Art Deco Foil set is 52 cards. Under each variant, the bars show how
        far each back’s set is; tap one to see that set.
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: colors.text, fontSize: 17, fontWeight: '900' },
  rarity: { fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  chevron: { color: colors.gold, fontSize: 20, fontWeight: '900', paddingHorizontal: 4 },
  sets: { flexDirection: 'row', gap: 8 },
  set: { flex: 1, gap: 3 },
  setTop: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  setCount: { color: colors.textDim, fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  bar: { height: 3, borderRadius: 2, backgroundColor: 'rgba(0,0,0,0.35)', overflow: 'hidden' },
  barFill: { height: 3, backgroundColor: colors.gold },
});
