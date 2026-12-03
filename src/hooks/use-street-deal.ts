import { playSound, preloadSounds } from '@/audio/sfx';
import { DEFAULT_GAME_DATA as data, playHand, previewHand, RuleError, type RunState } from '@/game';
import { recordProgress } from '@/storage/progress';
import { keepStreetCard, loadStreet, saveStreet } from '@/storage/street';
import { haptic } from '@/utils/haptics';
import { TOSS_MS } from '@/utils/timing';
import { bestHandType, bestPlay, currentSession, dayOver, streetDay, streetRewards, takeBlock, type StreetBlock, type StreetFix, type StreetSession } from '@/world/street';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useScoringSequence } from './use-scoring';
import { useObjectiveQueue, useSelection } from './use-selection';

/** How often the screen checks the clock: for the countdown to the next deal, and midnight. */
const TICK_MS = 30_000;

/**
 * A Street Deal day on this phone: the hand picked up so far, the selection
 * for the next hand and its scoring, and the card kept at the end. The rules
 * stay pure (src/world/street); this hook owns storage, timers, sounds and
 * haptics, like useGame does for runs. Each change is saved the moment it
 * happens; an animation (a hand scoring, a card let go) only shows it.
 *
 * `onScored` runs when a played hand has finished scoring.
 */
export function useStreetDeal(onScored?: () => void) {
  const [session, setSession] = useState<StreetSession | null>(null);
  const { selected, setSelected, toggle: toggleCard, clear: clearSelection } = useSelection(data.rules.maxCardsPerPlay);
  /** A card let go in a swap, on its way off the hand. */
  const [tossing, setTossing] = useState<string[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const objectives = useObjectiveQueue();
  /** Set once this screen kept the day's card, until the player moves on. */
  const [kept, setKept] = useState<{ newBest: boolean } | null>(null);
  const tossTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The day loaded: coming back to the screen reloads only when the date has moved on. */
  const loadedDay = useRef<string | null>(null);

  const load = useCallback(() => {
    loadStreet().then((s) => {
      loadedDay.current = streetDay(Date.now());
      setSession(s);
      setSelected([]);
      setKept(null);
    });
  }, [setSelected]);

  useFocusEffect(
    useCallback(() => {
      // This hook is all that changes the day, so what's on screen is current unless the date moved on.
      if (loadedDay.current !== streetDay(Date.now())) load();
      setNow(Date.now());
      const tick = setInterval(() => setNow(Date.now()), TICK_MS);
      return () => clearInterval(tick);
    }, [load]),
  );
  useEffect(() => {
    preloadSounds();
    return () => {
      if (tossTimer.current) clearTimeout(tossTimer.current);
    };
  }, []);

  // Midnight while the screen is open: a day with nothing to keep gives way to the new deal. A card
  // just kept here stays on screen until the player moves on.
  useEffect(() => {
    if (session && !currentSession(session, now) && !kept) load();
  }, [session, now, kept, load]);

  const save = useCallback((next: StreetSession) => {
    saveStreet(next).catch(() => {});
    setSession(next);
  }, []);

  const scored = useRef(onScored);
  useEffect(() => {
    scored.current = onScored;
  }, [onScored]);
  const handScored = useCallback(
    (run: RunState) => {
      setSelected([]);
      setSession((s) => s && { ...s, run });
      if (run.phase !== 'playing') {
        haptic.success();
        playSound('clear');
      }
      scored.current?.();
    },
    [setSelected],
  );
  const { scoring, start, skip } = useScoringSequence(handScored);
  const busy = scoring !== null || tossing.length > 0;

  /** Pick up a block's find from where the player is, letting `swap` go first when there's no room. */
  const take = useCallback(
    (block: StreetBlock, fix: StreetFix | null, swap?: string) => {
      if (!session || busy) return false;
      let next: StreetSession;
      try {
        next = takeBlock(data, session, block, fix, Date.now(), swap);
      } catch (e) {
        if (e instanceof RuleError) return false;
        throw e;
      }
      if (block.find.kind === 'special') {
        haptic.success();
        playSound('upgrade');
      } else {
        haptic.play();
        playSound(block.find.card.variant ? 'lucky' : 'select');
      }
      // A card let go flies off the hand first (src/components/hand-card.tsx); it's saved now, so leaving never undoes it.
      if (swap && session.run.hand.some((c) => c.id === swap)) {
        saveStreet(next).catch(() => {});
        setTossing([swap]);
        tossTimer.current = setTimeout(() => {
          tossTimer.current = null;
          setTossing([]);
          setSession(next);
        }, TOSS_MS);
      } else save(next);
      return true;
    },
    [session, busy, save],
  );

  const over = !!session && dayOver(session, now);
  const toggle = useCallback(
    (id: string) => {
      if (!busy && !over) toggleCard(id);
    },
    [busy, over, toggleCard],
  );

  const run = session?.run ?? null;
  const best = useMemo(() => (run ? bestPlay(data, run) : null), [run]);
  const bestType = useMemo(() => (run ? bestHandType(data, run.hand, run.upgrades) : null), [run]);

  const selectBest = useCallback(() => {
    if (best && !busy) setSelected(best.cards.map((c) => c.id));
  }, [best, busy, setSelected]);

  const play = useCallback(() => {
    if (!session || busy || !selected.length || session.run.playsRemaining <= 0) return;
    let played: ReturnType<typeof playHand>;
    try {
      played = playHand(data, session.run, selected, Date.now());
    } catch {
      return setSelected([]);
    }
    const { run: next, result } = played;
    // Saved now: the animation only shows it, and leaving mid-animation never undoes it.
    saveStreet({ ...session, run: next }).catch(() => {});
    recordProgress({ type: 'hand', result, run: next }).then(objectives.announce);
    haptic.play();
    playSound('play');
    start(result, next);
  }, [session, busy, selected, setSelected, objectives.announce, start]);

  const keep = useCallback(
    async (cardId: string) => {
      if (!session || session.kept) return;
      const r = await keepStreetCard(session, cardId);
      setSession(r.session);
      setKept({ newBest: r.newBest });
      haptic.big();
      playSound('clear');
    },
    [session],
  );
  const dismissKept = useCallback(() => setKept(null), []);

  const preview = useMemo(() => (run && !busy && selected.length ? previewHand(data, run, selected) : null), [run, busy, selected]);
  const rewards = useMemo(() => (session && over ? streetRewards(data, session.run, session.day, session.who) : []), [session, over]);

  return {
    session,
    run,
    now,
    over,
    selected,
    preview,
    scoring,
    busy,
    tossing,
    best,
    bestType,
    rewards,
    kept,
    objectiveDone: objectives.queue,
    dismissObjective: objectives.dismiss,
    take,
    toggle,
    clearSelection,
    selectBest,
    play,
    skipAnimation: skip,
    keep,
    /** After keeping an earlier day's card: on to today's deal. */
    nextDay: load,
    /** Done looking at today's kept card: back to the streets. */
    dismissKept,
  };
}
