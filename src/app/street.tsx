/**
 * Street Deal (doc/street-deal.md): today's cards lying on the blocks around
 * you. Walk onto a block to pick its card up, build a hand on your two pocket
 * cards with the special cards you find, and play it: three hands a day. Then
 * keep one card of your best hand.
 *
 * The screen has two modes over one hand: the street (the map, and the block
 * you tapped) and the table (pick cards and play them), which covers the map
 * while it's up. The map takes all of the screen above the hand, under the top
 * row, with a tapped block's panel floating on it. Location is watched only
 * while this screen is open, and never leaves the phone. The map and the panel
 * (StreetField) are the only part that follows the position, so a new fix
 * redraws only them.
 */
import { CountUp } from '@/components/effects';
import { HandCard, type DeckPoint } from '@/components/hand-card';
import { SEAL_HELP } from '@/components/card-seal';
import { HelpButton, HelpPart } from '@/components/help';
import { COLUMN, SCREEN_PAD, text } from '@/components/layout';
import { ObjectiveToast } from '@/components/objective-toast';
import { CardBack } from '@/components/pack';
import { CardSlot, PlayingCardView } from '@/components/playing-card';
import { ScoreTable } from '@/components/score-table';
import { Sheet } from '@/components/sheet';
import { SoundToggle } from '@/components/sound-toggle';
import { StreetDayEnd } from '@/components/street-day-end';
import { StreetMap } from '@/components/street-map';
import { DETAIL_ZOOM, type MapDetail, type StreetMapBlock } from '@/components/street-map-shared';
import { Button, Pips, ProgressBar } from '@/components/ui';
import { SpecialCardRow, UpgradeCard, UpgradeChip } from '@/components/upgrade-card';
import { cardLabel, createDeck, DEFAULT_GAME_DATA as data, getUpgrade, getVariant, sortCards, type HandTypeId, type PlayingCard } from '@/game';
import { scoringView } from '@/hooks/use-scoring';
import { useStreetDeal } from '@/hooks/use-street-deal';
import { useStreetPosition, type StreetLocationState } from '@/hooks/use-street-position';
import { loadArea } from '@/location/area';
import { notDrivingToday, setNotDrivingToday } from '@/storage/street';
import { colors, formatScore, rarityColors, textGlyphs, titleStyle } from '@/theme';
import { haptic } from '@/utils/haptics';
import { variantCardName } from '@/utils/names';
import { goBack, HOME } from '@/utils/navigation';
import {
  bestHandType,
  blocksInView,
  compass,
  featuredChallenge,
  formatDistance,
  formatDuration,
  holds,
  metersToBlock,
  nextDeal,
  pickupProblem,
  POCKET_CARDS,
  positionProblem,
  reachableCells,
  SPECIAL_CHANCE,
  STREET_MAX_SPEED_MPS,
  STREET_PLAYS,
  STREET_REACH_M,
  streetBlock,
  streetCell,
  streetDay,
  streetFind,
  streetTier,
  wouldMake,
  type PickupProblem,
  type StreetBlock,
  type StreetFix,
} from '@/world';
import { decode } from '@beaconsgg/geo';
import { router, useIsFocused } from 'expo-router';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

type Point = { lat: number; lng: number };
type Deal = ReturnType<typeof useStreetDeal>;

const GAP = 5;
/** The card in the block panel; the panel's height (it grows only for a two-line note), and its gap above the bottom of the map. */
const PANEL_CARD = 34;
const PANEL_H = 56;
const PANEL_H_COMPACT = 50;
const PANEL_GAP = 8;
/** The top row's background stays solid behind it, however far a notch pushes it down, then fades into the map over this much. */
const TOP_FADE = 12;
/** Hands named without "a": "Makes Two Pair", "Makes a Flush". */
const NO_ARTICLE: HandTypeId[] = ['two_pair', 'three_of_a_kind', 'four_of_a_kind'];
const makes = (t: HandTypeId) => `Makes ${NO_ARTICLE.includes(t) ? '' : 'a '}${data.hands[t].name}`;

export default function StreetDealScreen() {
  const [mode, setMode] = useState<'street' | 'play'>('street');
  // A hand has scored: back to the street to walk for the next one.
  const deal = useStreetDeal(useCallback(() => setMode('street'), []));
  const { session, run, scoring, selected, best, over, now } = deal;
  const { width, height } = useWindowDimensions();
  const colWidth = Math.min(width, COLUMN);
  const col = colWidth - 2 * SCREEN_PAD;
  // Short phones (an iPhone SE, small Androids): tighter spacing, so the map keeps room.
  const compact = height < 740;
  const insets = useSafeAreaInsets();
  // How far the top row reaches down over the map (below the notch, the Dynamic Island or a camera hole): the map centres in what's left.
  const [topH, setTopH] = useState(0);
  // New cards fly into the hand from the panel's card (measured by StreetField).
  const flyFrom = useRef<{ x: number; y: number } | null>(null);

  if (!session || !run) return <View style={styles.safe} />;

  const n = data.rules.handSize;
  const cardWidth = Math.min(58, Math.floor((col - GAP * (n - 1)) / n));
  const slot = Math.min(compact ? 36 : 46, Math.floor((col - 4 * 8) / data.rules.maxUpgrades));
  const playing = mode === 'play' && !over;
  // While a hand is scoring, the played cards are on the table, not in the hand.
  const shown = scoringView(scoring);
  const hand = sortCards(run.hand.filter((c) => !shown.played.has(c.id)), 'rank');
  const bestIds = new Set(best?.cards.map((c) => c.id) ?? []);
  const shownScore = scoring && shown.done ? scoring.next.totalScore : run.totalScore;
  // The end of the day: to keep a card, then the kept card until the player moves on.
  const showEnd = over && (session.kept === null || !!deal.kept);

  const backToStreet = () => {
    deal.clearSelection();
    setMode('street');
  };
  const closeEnd = () => {
    if (session.day === streetDay(now)) return deal.dismissKept();
    deal.nextDay();
    setMode('street');
  };
  const enterPlay = (first?: string) => {
    if (over || !run.hand.length || run.playsRemaining <= 0) return;
    setMode('play');
    if (first) deal.toggle(first);
    else deal.selectBest();
  };

  return (
    <View style={styles.safe}>
      {/* The street: the map under the top row, with the table over it while a hand is being played. */}
      <View style={[styles.stage, { width: colWidth }]}>
        <StreetField deal={deal} playing={playing} compact={compact} flyFrom={flyFrom} top={topH} />
        {playing ? (
          <View style={[styles.table, { paddingTop: topH }]}>
            <ScoreTable
              data={data}
              preview={deal.preview}
              scoring={scoring}
              cardWidth={Math.min(60, Math.floor((col - 4 * 6) / 5))}
              onSkip={deal.skipAnimation}
              hint={'Tap cards to choose a hand,\nthen play it.'}
              celebrate={!!scoring && scoring.result.score >= 300}
            />
          </View>
        ) : null}
        <View style={[styles.top, { paddingTop: insets.top }, compact && styles.topCompact]} onLayout={(e) => setTopH(Math.round(e.nativeEvent.layout.height))} pointerEvents="box-none">
          <LinearGradient colors={[colors.bg, colors.bg, colors.bgClear]} locations={[0, topH ? 1 - TOP_FADE / topH : 0.8, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
          <View style={styles.header}>
            <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="Back. Your day is saved." hitSlop={10}>
              <Text style={styles.close}>✕</Text>
            </Pressable>
            <DayScore score={shownScore} playsLeft={run.playsRemaining} over={over} now={now} />
            <View style={styles.headerRight}>
              <SoundToggle />
              <StreetHelp />
            </View>
          </View>
        </View>
      </View>

      <View style={[styles.col, { width: colWidth, paddingBottom: insets.bottom + (compact ? 6 : 10) }, compact && styles.colCompact]}>
        {/* The hand: seven places, filled as you pick cards up. */}
        <View style={styles.handHead}>
          <Text style={styles.label}>
            YOUR HAND{' '}
            <Text style={styles.count}>
              {run.hand.length}/{n}
            </Text>
          </Text>
          {best && !over ? (
            <Text style={styles.bestNow} numberOfLines={1}>
              BEST NOW · <Text style={{ color: colors.text }}>{data.hands[best.handType].name}</Text> · <Text style={{ color: colors.gold }}>{formatScore(best.score)}</Text>
            </Text>
          ) : null}
        </View>
        <View style={[styles.hand, { gap: GAP, paddingTop: playing ? Math.round(cardWidth * (compact ? 0.22 : 0.3)) : 2 }]}>
          {hand.map((card, i) => {
            const order = selected.indexOf(card.id);
            return (
              <View key={card.id} style={{ width: cardWidth }}>
                <HandCard width={cardWidth} slotX={i * (cardWidth + GAP)} deck={flyFrom} leaving={deal.tossing.includes(card.id)}>
                  <PlayingCardView
                    card={card}
                    width={cardWidth}
                    selected={playing && order >= 0}
                    order={playing && order >= 0 && selected.length > 1 ? order + 1 : undefined}
                    disabled={deal.busy || over}
                    onPress={() => (playing ? deal.toggle(card.id) : enterPlay(card.id))}
                  />
                </HandCard>
                {!playing && !over && bestIds.has(card.id) ? <View style={styles.bestMark} /> : null}
              </View>
            );
          })}
          {Array.from({ length: Math.max(0, n - hand.length) }, (_, i) => (
            <CardSlot key={`slot-${i}`} width={cardWidth} label="" />
          ))}
        </View>

        {/* In full while a hand is played, where each one shows what it does; small beside the button on the street. */}
        {playing ? <SpecialCardRow data={data} upgrades={run.upgrades} scoring={scoring} size={slot} star infoHeight={16} /> : null}

        {over ? (
          <Button label="Home" variant="secondary" onPress={() => router.replace(HOME)} />
        ) : playing ? (
          <View style={styles.actions}>
            <Button label="‹ MAP" variant="secondary" style={{ flex: 1 }} disabled={deal.busy} onPress={backToStreet} />
            <Button label="PLAY HAND" sublabel={`${run.playsRemaining} of ${STREET_PLAYS} left today`} style={{ flex: 2.2 }} disabled={deal.busy || !selected.length} onPress={deal.play} />
          </View>
        ) : (
          <View style={styles.actions}>
            <BonusCards upgrades={run.upgrades} />
            <Button label="PLAY A HAND" style={styles.play} disabled={!run.hand.length || deal.busy} onPress={() => enterPlay()} />
          </View>
        )}
      </View>

      {/* The day's end and objective toasts stay clear of the notch and the home indicator. */}
      <SafeAreaView style={StyleSheet.absoluteFill} pointerEvents="box-none">
        {showEnd ? (
          <StreetDayEnd
            session={session}
            rewards={deal.rewards}
            newBest={deal.kept?.newBest}
            now={now}
            onKeep={deal.keep}
            onClose={closeEnd}
            onHome={() => router.replace(HOME)}
          />
        ) : null}
        <ObjectiveToast def={deal.objectiveDone[0]} onDone={deal.dismissObjective} />
      </SafeAreaView>
    </View>
  );
}

/**
 * The street: the map of today's cards around the player, filling the stage.
 * Tapping a block opens a panel about it on the map's bottom edge, with the
 * swap sheet. The position lives here, so a new fix redraws only this part of
 * the screen; the map stays up under the table. `top` is how far the top
 * row covers the map: it centres in the rest.
 */
function StreetField({ deal, playing, compact, flyFrom, top }: { deal: Deal; playing: boolean; compact: boolean; flyFrom: DeckPoint; top: number }) {
  const session = deal.session!;
  const { run } = session;
  const { over, now } = deal;
  const pos = useStreetPosition(useIsFocused());
  const [picked, setPicked] = useState<string | null>(null);
  const [swapFor, setSwapFor] = useState<StreetBlock | null>(null);
  // The map follows the player until they pan it; ◎ brings it back.
  const [panned, setPanned] = useState<Point | null>(null);
  const [home, setHome] = useState<Point | null>(null);
  useEffect(() => {
    loadArea().then((a) => setHome(a ? { lat: a.lat, lng: a.lng } : featuredChallenge().home));
  }, []);

  // The player said they're not driving: speed doesn't pause pickups for the rest of the day.
  const [notDriving, setNotDriving] = useState(false);
  const [askDriving, setAskDriving] = useState(false);
  useEffect(() => {
    notDrivingToday().then(setNotDriving);
  }, [session.day]);
  const confirmNotDriving = () => {
    setNotDrivingToday().catch(() => {});
    setNotDriving(true);
    setAskDriving(false);
  };
  // What counts as where the player is: a fix from before the screen was last left puts nothing in reach until a new one comes.
  const fix = useMemo(() => (pos.fix && notDriving ? { ...pos.fix, speed: null } : pos.fix), [pos.fix, notDriving]);
  const current = fix && !fix.stale ? fix : null;
  const center = panned ?? fix ?? home;
  // Zoomed out, the cards are drawn smaller, then as dots, and there are more of them.
  const [detail, setDetail] = useState<MapDetail>('card');
  const [size, setSize] = useState({ width: 0, height: 0 });
  // The blocks on the map at the furthest zoom it draws them like this. Worked out again only when it looks at another block.
  const lookCell = center ? streetCell(center) : null;
  const around = useMemo(() => (lookCell && size.width ? blocksInView(data, session.day, decode(lookCell), size, DETAIL_ZOOM[detail]) : []), [session.day, lookCell, size, detail]);
  const problem = current ? positionProblem(current) : null;
  // Kept the same while the player stays on the same blocks, so the map isn't redrawn on every fix.
  const reachKey = current && !problem ? reachableCells(current).join(',') : '';
  const reach = useMemo(() => (reachKey ? reachKey.split(',') : []), [reachKey]);
  // What each of the 52 cards would make, worked out when the hand changes (after the pickup has shown), not as the map moves.
  const hand = useDeferredValue(run);
  const hints = useMemo(() => {
    const out = new Map<string, HandTypeId | null>();
    if (over) return out;
    const now = bestHandType(data, hand.hand, hand.upgrades);
    for (const c of createDeck()) out.set(c.id, wouldMake(data, hand, c, now));
    return out;
  }, [hand, over]);
  const taken = useMemo(() => new Set(session.taken), [session.taken]);
  const toMapBlock = useCallback(
    (b: StreetBlock): StreetMapBlock => {
      const held = holds(run, b.find);
      return {
        ...b,
        taken: taken.has(b.cell),
        held,
        // A block with a card already in hand doesn't glow.
        reachable: !held && reach.includes(b.cell),
        hint: b.find.kind === 'card' ? (hints.get(b.find.card.id) ?? null) : null,
      };
    },
    [taken, reach, hints, run],
  );
  // With the open block, even once the map has moved on from it.
  const shown = useMemo(() => (picked && !around.some((b) => b.cell === picked) ? [...around, streetBlock(data, session.day, picked)] : around), [around, picked, session.day]);
  const blocks = useMemo(() => shown.map(toMapBlock), [shown, toMapBlock]);
  // The block the panel is about: the one tapped on the map.
  const focus = blocks.find((b) => b.cell === picked) ?? null;
  // The nearest block in reach with something for the hand: it buzzes when the player steps onto it.
  const near = over ? null : (reach.find((c) => !taken.has(c) && !holds(run, streetFind(data, session.day, c))) ?? null);
  const lastNear = useRef<string | null>(null);
  useEffect(() => {
    // Only a block that hasn't just buzzed: a fix that wobbles out of reach and back doesn't buzz again.
    if (!near || near === lastNear.current) return;
    lastNear.current = near;
    haptic.tap();
  }, [near]);
  // With no block open, the panel shows only for something the player has to know.
  const note = over ? 'over' : (problem ?? (near && !session.taken.length ? 'first' : null));
  const panelOpen = !playing && (!!focus || (!!note && !!current));
  // What lies over the bottom of the map, measured: the attribution stays above it.
  const [panelH, setPanelH] = useState(0);
  const [cardH, setCardH] = useState(0);
  const panelSpace = panelOpen ? panelH + PANEL_GAP : 0;
  const panelCard = useRef<View>(null);
  const measureFrom = () =>
    panelCard.current?.measureInWindow((x, y, w, h) => {
      if (w) flyFrom.current = { x: x + w / 2, y: y + h / 2 };
    });
  const take = (block: StreetBlock, swap?: string) => {
    measureFrom();
    if (deal.take(block, fix, swap)) {
      setPicked(null);
      setSwapFor(null);
    }
  };
  /** Development builds: stand on a block, to try the game from a desk. */
  const walkTo = pos.walkTo
    ? (p: Point) => {
        pos.walkTo!(p);
        setPanned(null);
      }
    : undefined;

  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={(e) => {
        // Its tallest: the map is shorter while a hand is played, and the blocks needn't be worked out again for that.
        const { width, height } = e.nativeEvent.layout;
        setSize((s) => (s.width === width && s.height >= height ? s : { width, height }));
      }}
    >
      {/* Once the header has been measured, so the map opens centred in what it leaves, not easing there. */}
      {center && top ? (
        <StreetMap
          center={center}
          you={fix}
          blocks={blocks}
          selected={picked}
          detail={detail}
          onDetail={setDetail}
          top={top}
          panel={panelSpace + (current ? 0 : cardH + PANEL_GAP)}
          onBlockPress={setPicked}
          onMoved={setPanned}
          style={styles.map}
        />
      ) : null}
      {fix && panned ? (
        <Pressable
          onPress={() => setPanned(null)}
          accessibilityRole="button"
          accessibilityLabel="Back to where I am"
          hitSlop={6}
          style={({ pressed }) => [styles.locate, { top: top + 6 }, pressed && { opacity: 0.6 }]}
        >
          <Text style={styles.locateIcon}>◎</Text>
        </Pressable>
      ) : null}
      {!current ? <LocationCard state={pos.state} approximate={pos.approximate} onPrecise={pos.askPrecise} onLocate={pos.locate} bottom={panelSpace + PANEL_GAP} onHeight={setCardH} /> : null}

      {panelOpen ? (
        <View style={[styles.panelWrap, compact && styles.panelWrapCompact]} onLayout={(e) => setPanelH(Math.round(e.nativeEvent.layout.height))}>
          <BlockPanel
            focus={focus}
            pickup={focus ? pickupProblem(data, session, focus, fix, now) : null}
            bestType={deal.bestType}
            compact={compact}
            fix={current}
            note={note}
            now={now}
            score={session.run.totalScore}
            cardRef={panelCard}
            onCardLayout={measureFrom}
            onTake={() => focus && take(focus)}
            onSwap={() => focus && setSwapFor(focus)}
            onClear={() => setPicked(null)}
            onWalk={walkTo && focus ? () => walkTo(focus.center) : undefined}
            onNotDriving={() => setAskDriving(true)}
            precise={pos.approximate ? <Button label={pos.approximate === 'ask' ? 'TURN ON' : 'SETTINGS'} size="sm" variant="secondary" onPress={pos.askPrecise} /> : null}
          />
        </View>
      ) : null}

      <Sheet visible={askDriving} onClose={() => setAskDriving(false)} closeLabel="Keep it on">
        <Text style={styles.sheetTitle}>Not driving?</Text>
        <Text style={text.body}>
          {`Pickups pause above ${speedLimit} so nobody plays behind the wheel. If you’re walking, on a bike or a passenger, turn the check off for the rest of today.`}
        </Text>
        <Button label="I’M NOT DRIVING" onPress={confirmNotDriving} />
      </Sheet>
      <SwapSheet block={swapFor} hand={sortCards(session.run.hand, 'rank')} upgrades={session.run.upgrades} bestIds={new Set(deal.best?.cards.map((c) => c.id) ?? [])} onSwap={(id) => swapFor && take(swapFor, id)} onClose={() => setSwapFor(null)} />
    </View>
  );
}

/** Today's score, the plays left, and the next reward tier to reach: the middle of the top row. */
function DayScore({ score, playsLeft, over, now }: { score: number; playsLeft: number; over: boolean; now: number }) {
  const { tier, next } = streetTier(score);
  const aim = rarityColors[(over ? tier : (next ?? tier)).rarity];
  return (
    <View style={styles.day}>
      <View style={styles.dayRow}>
        <CountUp value={score} format={formatScore} style={styles.score} duration={600} />
        <Text style={styles.goal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {over ? (
            `New deal in ${formatDuration(nextDeal(now) - now)}`
          ) : (
            <>
              <Text style={{ color: aim.edge, fontWeight: '900' }}>{aim.label}</Text>
              {next ? ` at ${formatScore(next.score)}` : ' reward'}
            </>
          )}
        </Text>
        <View accessible accessibilityLabel={`${playsLeft} of ${STREET_PLAYS} plays left`}>
          <Pips total={STREET_PLAYS} left={playsLeft} color={colors.chips} />
        </View>
      </View>
      <ProgressBar fraction={next && !over ? (score - tier.score) / (next.score - tier.score) : 1} color={aim.edge} height={4} />
    </View>
  );
}

/** The bonus cards held, small, beside PLAY A HAND while the map has the room. A tap shows what they do. */
function BonusCards({ upgrades }: { upgrades: string[] }) {
  const [open, setOpen] = useState(false);
  const max = data.rules.maxUpgrades;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${upgrades.length} of ${max} bonus cards. See what they do`}
        style={({ pressed }) => [styles.bonus, pressed && { opacity: 0.6 }]}
      >
        {upgrades.length ? (
          <View style={styles.bonusFan}>
            {upgrades.map((id) => {
              const u = getUpgrade(data, id);
              const r = rarityColors[u.rarity];
              return (
                <View key={id} style={[styles.bonusCard, { backgroundColor: r.bg, borderColor: r.edge }]}>
                  <Text allowFontScaling={false} style={styles.bonusIcon} numberOfLines={1} adjustsFontSizeToFit>
                    {textGlyphs(u.icon)}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
        <Text style={styles.bonusCount}>
          ★ {upgrades.length}/{max}
        </Text>
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <Text style={styles.sheetTitle}>Your bonus cards</Text>
        <Text style={text.body}>They score with every hand you play today. Find them on ★ blocks, and hold up to {max}.</Text>
        {upgrades.map((id) => (
          <UpgradeCard key={id} upgrade={getUpgrade(data, id)} compact />
        ))}
      </Sheet>
    </>
  );
}

const LOCATION_COPY: Record<StreetLocationState, { title: string; body: string; button?: string }> = {
  idle: { title: 'Your streets are dealt', body: 'Every block holds a card today. Share your location to see yours: it stays on this phone.', button: 'SHOW MY STREETS' },
  starting: { title: 'Finding you…', body: 'Looking for your block. Outdoors is quickest.' },
  watching: { title: 'Finding you…', body: 'Looking for your block. Outdoors is quickest.' },
  denied: { title: 'Location is off', body: 'Allow location for STACKED in your settings to pick up cards. It never leaves this phone.', button: 'SHOW MY STREETS' },
  off: { title: 'Location services are off', body: 'Turn them on to see the cards on your streets.', button: 'SHOW MY STREETS' },
  error: { title: 'Couldn’t find you', body: 'Try again, ideally outdoors.', button: 'TRY AGAIN' },
};

/** Only approximate location is allowed. Android then sends a position every ten minutes at best, so this can't wait for one. */
const ROUGH_COPY = {
  title: 'Precise location is off',
  body: 'Street Deal needs it to tell one block from the next. It never leaves this phone.',
  ask: 'TURN IT ON',
  settings: 'OPEN SETTINGS',
};

/** Over the map until the player's position is known: why, and the way to share it. */
function LocationCard({ state, approximate, onPrecise, onLocate, bottom, onHeight }: { state: StreetLocationState; approximate: ReturnType<typeof useStreetPosition>['approximate']; onPrecise: () => void; onLocate: () => void; bottom: number; onHeight: (height: number) => void }) {
  const rough = approximate && (state === 'starting' || state === 'watching');
  const copy = rough ? { ...ROUGH_COPY, button: ROUGH_COPY[approximate] } : LOCATION_COPY[state];
  return (
    <View style={[styles.locationCard, { bottom }]} onLayout={(e) => onHeight(Math.round(e.nativeEvent.layout.height))}>
      <Text style={styles.locationTitle}>{copy.title}</Text>
      <Text style={styles.locationBody}>{copy.body}</Text>
      {copy.button ? <Button label={copy.button} onPress={rough ? onPrecise : onLocate} style={{ alignSelf: 'stretch' }} /> : null}
    </View>
  );
}

/** The speed that pauses pickups, in the miles the app shows distances in. */
const speedLimit = `${Math.round(STREET_MAX_SPEED_MPS * 2.23694)} mph`;

/** Why the player's position can't pick anything up. `rough`: they allowed only approximate location. */
const positionNote = (problem: 'fuzzy' | 'moving', fix: StreetFix | null, rough: boolean) =>
  problem === 'fuzzy' && rough
    ? 'Street Deal needs your precise location to tell blocks apart.'
    : problem === 'fuzzy'
    ? `Your location is fuzzy (±${formatDistance(fix?.accuracy ?? 0)}). Step outside, or wait a moment.`
    : `Pickups pause above ${speedLimit}. Street Deal is for walking.`;

/** The line under a block's name in the panel: why it can't be picked up, or what it holds and would make. */
function blockDetail(focus: StreetMapBlock, pickup: PickupProblem | null, bestType: HandTypeId | null, fix: StreetFix | null, rough: boolean): { text: string; gold?: boolean } {
  if (pickup === 'fuzzy' || pickup === 'moving') return { text: positionNote(pickup, fix, rough) };
  const find = focus.find;
  if (find.kind === 'special') return { text: pickup === 'held' ? 'You already hold this one.' : textGlyphs(getUpgrade(data, find.upgrade).description) };
  if (pickup === 'held') return { text: `You already hold ${textGlyphs(cardLabel(find.card))}.` };
  if (focus.hint) return { text: `${makes(focus.hint)}${bestType ? ` · now ${data.hands[bestType].name}` : ''}`, gold: true };
  if (find.card.variant) return { text: textGlyphs(getVariant(data, find.card.variant).description) };
  return { text: 'Doesn’t improve your best hand yet.' };
}

/**
 * What's on the block the player tapped, and the way to pick it up. With no
 * block open, what they have to know: the day is done, their position can't
 * pick anything up, or (until the day's first pickup) how to.
 */
function BlockPanel({
  focus,
  pickup,
  bestType,
  compact,
  fix,
  note,
  now,
  score,
  cardRef,
  onCardLayout,
  onTake,
  onSwap,
  onClear,
  onWalk,
  onNotDriving,
  precise,
}: {
  focus: StreetMapBlock | null;
  pickup: PickupProblem | null;
  bestType: HandTypeId | null;
  compact: boolean;
  /** The player's current fix (never a stale one). */
  fix: StreetFix | null;
  note: 'over' | 'first' | ReturnType<typeof positionProblem>;
  now: number;
  score: number;
  cardRef: RefObject<View | null>;
  onCardLayout: () => void;
  onTake: () => void;
  onSwap: () => void;
  onClear: () => void;
  onWalk?: () => void;
  onNotDriving: () => void;
  /** The button that turns on precise location, when the player allowed only approximate. */
  precise: ReactNode;
}) {
  if (!focus) {
    if (note === 'over') {
      return (
        <Text style={styles.panelNote}>
          Today’s deal is done at <Text style={styles.hintInline}>{formatScore(score)}</Text>. A new one lands on the streets at midnight, in {formatDuration(nextDeal(now) - now)}.
        </Text>
      );
    }
    if (note === 'fuzzy' || note === 'moving')
      return (
        <View style={styles.panel}>
          <Text style={[styles.panelNote, { flex: 1 }]}>{positionNote(note, fix, !!precise)}</Text>
          {note === 'fuzzy' ? precise : null}
          {note === 'moving' ? <Button label="NOT DRIVING?" size="sm" variant="secondary" onPress={onNotDriving} /> : null}
        </View>
      );
    return <Text style={styles.panelNote}>Tap a gold block to pick up its card.</Text>;
  }

  const find = focus.find;
  const inReach = pickup === null || pickup === 'full' || pickup === 'held';
  const distance = fix ? metersToBlock(fix, focus.bounds) : null;
  const where = focus.taken
    ? 'Picked up today'
    : inReach
      ? distance === 0
        ? 'On your block'
        : 'In reach'
      : fix && distance !== null
        ? `${formatDistance(distance)} ${compass(fix, focus.center)}`
        : 'Share your location to pick it up';
  const title = find.kind === 'special' ? `★ ${getUpgrade(data, find.upgrade).name}` : find.card.variant ? variantCardName(find.card.variant, find.card) : textGlyphs(cardLabel(find.card));
  const detail = blockDetail(focus, pickup, bestType, fix, !!precise);
  const action =
    pickup === null ? (
      <Button label="PICK UP" size="sm" onPress={onTake} />
    ) : pickup === 'full' ? (
      <Button label="SWAP" size="sm" onPress={onSwap} />
    ) : pickup === 'moving' ? (
      <Button label="NOT DRIVING?" size="sm" variant="secondary" onPress={onNotDriving} />
    ) : pickup === 'fuzzy' ? (
      precise
    ) : pickup === 'out_of_reach' && onWalk ? (
      <Button label="DEV: GO" size="sm" variant="ghost" onPress={onWalk} />
    ) : null;

  return (
    <View style={styles.panel}>
      <View ref={cardRef} onLayout={onCardLayout} collapsable={false}>
        {find.kind === 'special' ? (
          <UpgradeChip upgrade={getUpgrade(data, find.upgrade)} size={PANEL_CARD} />
        ) : focus.taken ? (
          <CardBack width={PANEL_CARD} />
        ) : (
          <PlayingCardView card={find.card} width={PANEL_CARD} />
        )}
      </View>
      <View style={styles.panelBody}>
        <Text style={[styles.panelWhere, inReach && !focus.taken && { color: colors.goldEdge }]} numberOfLines={1}>
          {where.toUpperCase()}
        </Text>
        <Text style={styles.panelTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.panelDetail, detail.gold && { color: colors.gold }]} numberOfLines={compact ? 1 : 2}>
          {detail.text}
        </Text>
      </View>
      {action}
      <Pressable onPress={onClear} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
        <Text style={styles.panelClose}>✕</Text>
      </Pressable>
    </View>
  );
}

/** A full hand (or a full set of special cards): choose one to let go for the block's find. */
function SwapSheet({
  block,
  hand,
  upgrades,
  bestIds,
  onSwap,
  onClose,
}: {
  block: StreetBlock | null;
  hand: PlayingCard[];
  upgrades: string[];
  bestIds: Set<string>;
  onSwap: (id: string) => void;
  onClose: () => void;
}) {
  const find = block?.find;
  return (
    <Sheet visible={!!block} onClose={onClose} closeLabel="Leave it">
      {find?.kind === 'card' ? (
        <>
          <Text style={styles.sheetTitle}>Your hand is full</Text>
          <Text style={text.body}>Let one card go for the {textGlyphs(cardLabel(find.card))}. A card let go counts as a discard. Gold marks the cards in your best hand.</Text>
          <View style={styles.swapRow}>
            {hand.map((c) => (
              <View key={c.id}>
                <PlayingCardView card={c} width={42} onPress={() => onSwap(c.id)} />
                {bestIds.has(c.id) ? <View style={styles.bestMark} /> : null}
              </View>
            ))}
          </View>
        </>
      ) : find?.kind === 'special' ? (
        <>
          <Text style={styles.sheetTitle}>No room for {getUpgrade(data, find.upgrade).name}</Text>
          <Text style={text.body}>You can hold {data.rules.maxUpgrades} bonus cards. Let one go to take it.</Text>
          <View style={{ gap: 8 }}>
            {upgrades.map((id) => (
              <UpgradeCard key={id} upgrade={getUpgrade(data, id)} compact onPress={() => onSwap(id)} />
            ))}
          </View>
        </>
      ) : null}
    </Sheet>
  );
}

function StreetHelp() {
  return (
    <HelpButton title="Street Deal">
      <HelpPart title="THE DEAL">
        {`Every block on the map holds a card today, the same for everyone. About 1 block in ${Math.round(1 / SPECIAL_CHANCE)} holds a ★ bonus card, and a few cards are shiny variants. The streets are dealt again at midnight.`}
      </HelpPart>
      <HelpPart title="PICKING UP">
        {`Walk onto a block, or within ${STREET_REACH_M} m of it, and it glows gold: tap it to pick up its card. You start the day with ${POCKET_CARDS} pocket cards and can hold ${data.rules.handSize} cards and ${data.rules.maxUpgrades} bonus cards. Each block once a day. A gold ↑ on a card says what it would make. Zoom out to plan a walk: a gold dot on a card means the same. All the way out the cards are dots: big ones improve your hand, green ones are bonus cards.`}
      </HelpPart>
      <HelpPart title="PLAYING">
        {`You have ${STREET_PLAYS} plays a day. Choose up to ${data.rules.maxCardsPerPlay} of your cards and play them: they score with your bonus cards, then they’re gone, so walk on and build the next hand. The day’s score is the total.`}
      </HelpPart>
      <HelpPart title="YOUR CARD">
        After your last hand, keep one card of your best hand. The higher the day’s score, the rarer its variant, and it comes with the Street back, found nowhere else.
      </HelpPart>
      <HelpPart title="SEALS">{SEAL_HELP}</HelpPart>
      <HelpPart title="YOUR LOCATION">
        Used only while this screen is open, and it never leaves this phone: the deal is worked out right here. Stay on paths you’re allowed on; a block can be picked up from its edge.
      </HelpPart>
    </HelpButton>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg, alignItems: 'center' },
  stage: { flex: 1, overflow: 'hidden' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: SCREEN_PAD, paddingBottom: 14 },
  topCompact: { paddingBottom: 10 },
  col: { paddingHorizontal: SCREEN_PAD, paddingTop: 6, gap: 8 },
  colCompact: { gap: 5, paddingTop: 4 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6 },
  close: { color: colors.textDim, fontSize: 20, fontWeight: '900', width: 20, textAlign: 'center' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { color: colors.textMute, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  count: { color: colors.textDim, fontWeight: '700', letterSpacing: 0 },
  day: { flex: 1, gap: 4, paddingHorizontal: 12 },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  score: { color: colors.text, fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'], lineHeight: 24 },
  goal: { color: colors.textDim, fontSize: 12, flex: 1 },
  // Covers the whole map (the top row stays over it): the table sits below that.
  table: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, paddingHorizontal: SCREEN_PAD },
  // Full bleed: the stage is the map's frame. Flex, not absolute: maplibre's web CSS makes its container position: relative.
  map: { flex: 1, borderRadius: 0, borderWidth: 0 },
  locate: {
    position: 'absolute',
    right: SCREEN_PAD,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.bgDeep,
    borderWidth: 1,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locateIcon: { color: colors.gold, fontSize: 20, fontWeight: '900', lineHeight: 24 },
  locationCard: {
    position: 'absolute',
    left: SCREEN_PAD,
    right: SCREEN_PAD,
    backgroundColor: colors.scrim,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.gold,
    padding: 14,
    gap: 6,
    alignItems: 'center',
  },
  locationTitle: { color: colors.text, fontSize: 19, textAlign: 'center', ...titleStyle() },
  locationBody: { color: colors.textDim, fontSize: 13, lineHeight: 18, textAlign: 'center', marginBottom: 4 },
  // Floats on the map's bottom edge, with a shadow to lift it off the streets.
  panelWrap: {
    position: 'absolute',
    left: SCREEN_PAD,
    right: SCREEN_PAD,
    bottom: PANEL_GAP,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 6,
    backgroundColor: colors.panel,
    minHeight: PANEL_H,
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 7,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  panelWrapCompact: { minHeight: PANEL_H_COMPACT, paddingVertical: 5 },
  panel: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  panelBody: { flex: 1, gap: 1 },
  panelWhere: { color: colors.textMute, fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  panelTitle: { color: colors.text, fontSize: 15, fontWeight: '900' },
  panelDetail: { color: colors.textDim, fontSize: 12, lineHeight: 16 },
  panelClose: { color: colors.textDim, fontSize: 18, fontWeight: '900', paddingHorizontal: 4 },
  panelNote: { color: colors.textDim, fontSize: 13, lineHeight: 18 },
  hintInline: { color: colors.gold, fontWeight: '900' },
  handHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginTop: 2 },
  bestNow: { color: colors.textMute, fontSize: 11, fontWeight: '900', letterSpacing: 0.8, flexShrink: 1 },
  hand: { flexDirection: 'row' },
  bestMark: { height: 3, borderRadius: 2, backgroundColor: colors.gold, marginTop: 4, marginHorizontal: 6 },
  actions: { flexDirection: 'row', gap: 8 },
  play: { flex: 1, minHeight: 46 },
  bonus: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.line, borderRadius: 4, paddingHorizontal: 10 },
  bonusFan: { flexDirection: 'row', marginRight: 4 },
  // Overlapping, so five still leave the button its room.
  bonusCard: { width: 22, height: 29, marginRight: -6, borderRadius: 3, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  bonusIcon: { color: colors.text, fontSize: 11, fontWeight: '900' },
  bonusCount: { color: colors.textDim, fontSize: 13, fontWeight: '900' },
  sheetTitle: { color: colors.text, fontSize: 22, ...titleStyle() },
  swapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
});
