import {
  chooseUpgrade,
  createRun,
  DEFAULT_GAME_DATA,
  discardCards,
  playCost,
  playHand,
  previewHand,
  type RunState,
  type ScoreResult,
} from '@/game';
import { TOSS_MS } from '@/utils/timing';
import { activeBacks, activeDeck } from '@/collection/deck';
import { loadAllCards, recordChallengeRun } from '@/storage/collection';
import { loadDeck, loadDeckBacks } from '@/storage/deck';
import { loadRun, noteOffer, recordRunEnd, saveRun, type RunSlot } from '@/storage/saves';
import { router } from 'expo-router';
import { recordProgress } from '@/storage/progress';
import type { ObjectiveDefinition } from '@/progress/objectives';
import { challengeRunOptions, getChallenge, stackIdOfRun, pickupRun, raidIdOfRun, raidRun } from '@/world';
import { nextAttempt, queueRaidScore, recordWinForPass } from '@/storage/raids';
import { recordStackWin } from '@/storage/stack-wins';
import { playChip, playSound, preloadSounds } from '@/audio/sfx';
import { haptic } from '@/utils/haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const data = DEFAULT_GAME_DATA;

/** A short random seed for a new Arcade run (the engine itself never uses Math.random). Not for security. */
function randomSeed(): string {
  return Math.floor(Math.random() * 36 ** 8)
    .toString(36)
    .toUpperCase()
    .padStart(8, '0');
}

/** Animation timings (ms). Kept short: runs are meant to be fast. */
const TIMING = { intro: 380, step: 210, total: 650 };

export interface ScoringAnimation {
  result: ScoreResult;
  next: RunState;
  /** Index into result.steps currently shown; steps.length means "total". */
  step: number;
}

export interface RunEnd {
  newBest: boolean;
  /** This win completed a raid pass. */
  passEarned?: boolean;
}

/** A fresh run: a challenge's fixed configuration, or an Arcade run with the player's own variants. */
async function freshRun(challengeId: string | undefined): Promise<RunState> {
  const stackId = stackIdOfRun(challengeId);
  if (stackId) {
    const { seed, challenge } = pickupRun(stackId);
    return createRun(data, seed, Date.now(), { challenge });
  }
  const raidId = raidIdOfRun(challengeId);
  if (raidId) {
    // Each raid run gets its own deal; everyone's first run in a raid deals the same cards.
    const { seed, challenge } = raidRun(raidId, await nextAttempt(raidId));
    return createRun(data, seed, Date.now(), { challenge });
  }
  const def = challengeId ? getChallenge(challengeId) : undefined;
  if (def) {
    const { seed, options } = challengeRunOptions(def);
    return createRun(data, seed, Date.now(), options);
  }
  try {
    const [saved, owned, backs] = await Promise.all([loadDeck(), loadAllCards(), loadDeckBacks()]);
    const personalVariants = activeDeck(data, saved, owned);
    return createRun(data, randomSeed(), Date.now(), { personalVariants, cardBacks: activeBacks(data, personalVariants, backs, owned) });
  } catch {
    // A stale or unknown collected variant must never block the Arcade.
    return createRun(data, randomSeed(), Date.now());
  }
}

const isOver = (r: RunState) => r.phase === 'won' || r.phase === 'lost';

/** Record a finished run (profile stats; a challenge run becomes a local draft contribution). */
function recordEnd(run: RunState, onCompleted: (done: ObjectiveDefinition[]) => void): Promise<RunEnd> {
  // A stack's pickup run is a mini-game: a win lets the player pick a card there. It isn't
  // a full run, so it never counts toward best scores, wins or run achievements.
  const stackId = stackIdOfRun(run.challenge?.id);
  if (stackId) return (run.phase === 'won' ? recordStackWin(stackId, run.id) : Promise.resolve()).then(() => ({ newBest: false }));
  // A raid run is the same kind of mini-game. Its score is kept until the raid confirms it: the
  // results screen sends it, and the raid screen or Home sends it later if that didn't work.
  const raidId = raidIdOfRun(run.challenge?.id);
  if (raidId) return queueRaidScore(raidId, run.id, run.roundScore).then(() => ({ newBest: false }), () => ({ newBest: false }));
  const def = run.challenge ? getChallenge(run.challenge.id) : undefined;
  if (def) recordChallengeRun(def, run).catch(() => {});
  recordProgress({ type: 'run_end', run }).then(onCompleted);
  // Every third won run (Arcade or a community challenge) earns a raid pass.
  const pass = run.phase === 'won' ? recordWinForPass().catch(() => false) : Promise.resolve(false);
  return Promise.all([recordRunEnd(run), pass]).then(([end, passEarned]) => ({ newBest: end.newBest, passEarned }));
}

/**
 * Owns the active run: engine calls, selection, the scoring animation
 * sequence, and local persistence. The engine stays pure; this hook is the
 * only place that knows about timers, storage and haptics.
 *
 * A played hand is saved (and a finished run recorded) the moment it's
 * played; the animation only shows it. Leaving mid-animation never undoes it.
 */
export function useGame(mode: 'new' | 'continue', challengeId?: string) {
  const slot: RunSlot = challengeId ? `challenge:${challengeId}` : 'arcade';
  const [run, setRun] = useState<RunState | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [scoring, setScoring] = useState<ScoringAnimation | null>(null);
  const [runEnd, setRunEnd] = useState<RunEnd | null>(null);
  const [objectiveDone, setObjectiveDone] = useState<ObjectiveDefinition[]>([]);
  const announce = useCallback((done: ObjectiveDefinition[]) => {
    if (done.length) setObjectiveDone((q) => [...q, ...done]);
  }, []);
  const dismissObjective = useCallback(() => setObjectiveDone((q) => q.slice(1)), []);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The last state committed, so a Skip tap racing the timer can't commit (and record) twice. */
  const committed = useRef<RunState | null>(null);
  /** A finished run's record, started when the hand was played. */
  const ending = useRef<Promise<RunEnd> | null>(null);

  // Load or start a run, once per slot. After starting a new run the route
  // switches to "continue", so a reload or remount picks the saved run up again.
  const mode0 = useRef(mode);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = mode0.current === 'continue' ? await loadRun(slot) : null;
      const next = saved ?? (await freshRun(challengeId));
      if (cancelled) return;
      setRun(next);
      if (!saved) {
        await saveRun(next, slot);
        if (!cancelled) router.setParams({ mode: 'continue' });
      }
      if (next.offer) noteOffer(next.offer);
    })();
    return () => {
      cancelled = true;
    };
  }, [slot, challengeId]);

  useEffect(() => {
    preloadSounds();
  }, []);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const commit = useCallback((next: RunState) => {
    if (committed.current === next) return;
    committed.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setScoring(null);
    setSelected([]);
    setRun(next);
    saveRun(next, slot);
    if (next.phase === 'choosing_upgrade') {
      haptic.success();
      playSound('clear');
      if (next.offer) noteOffer(next.offer);
    } else if (next.phase === 'won' || next.phase === 'lost') {
      if (next.phase === 'won') {
        haptic.success();
        playSound('clear');
      } else {
        haptic.fail();
        playSound('lose');
      }
      (ending.current ?? recordEnd(next, announce)).then(setRunEnd);
      ending.current = null;
    }
  }, [slot, announce]);

  // Drive the scoring animation.
  useEffect(() => {
    if (!scoring) return;
    const { step, result, next } = scoring;
    const last = result.steps.length;
    const delay = step === 0 ? TIMING.intro : step >= last ? TIMING.total : TIMING.step;
    timer.current = setTimeout(() => {
      if (step >= last) commit(next);
      else {
        const s = result.steps[step + 1];
        if (!s) {
          haptic.big();
          playSound('total');
        } else if (s.event === 'shatter') {
          haptic.fail();
          playSound('shatter');
        } else if (s.event === 'lucky') {
          haptic.play();
          playSound('lucky');
        } else if (s.xmult) {
          haptic.big();
          playSound('xmult');
        } else if (s.mult) {
          haptic.play();
          playSound('mult');
        } else {
          haptic.tick();
          // Each chip in this hand plays one step higher on the ladder.
          playChip(result.steps.slice(1, step + 2).filter((x) => x.chips && !x.mult && !x.xmult).length - 1);
        }
        setScoring({ ...scoring, step: step + 1 });
      }
    }, delay);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [scoring, commit]);

  // Discarded cards fly off before the hand refills (src/components/hand-card.tsx).
  const [tossing, setTossing] = useState<string[]>([]);
  const tossTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (tossTimer.current) clearTimeout(tossTimer.current);
  }, []);

  const busy = scoring !== null || tossing.length > 0;

  const toggle = useCallback(
    (id: string) => {
      if (busy || run?.phase !== 'playing') return;
      const deselecting = selected.includes(id);
      if (!deselecting && selected.length >= data.rules.maxCardsPerPlay) return;
      // The limit is enforced again on the latest state: two taps in one frame can't exceed it.
      setSelected((sel) =>
        sel.includes(id) ? sel.filter((s) => s !== id) : sel.length < data.rules.maxCardsPerPlay ? [...sel, id] : sel,
      );
      haptic.select();
      playSound(deselecting ? 'deselect' : 'select', 0.7);
    },
    [busy, run?.phase, selected],
  );

  const play = useCallback(() => {
    if (!run || busy || selected.length === 0 || run.playsRemaining <= 0) return;
    let played: ReturnType<typeof playHand>;
    try {
      played = playHand(data, run, selected, Date.now());
    } catch {
      return setSelected([]); // a selection the rules don't allow: never crash the run
    }
    const { run: next, result } = played;
    saveRun(next, slot);
    recordProgress({ type: 'hand', result, run: next }).then(announce);
    if (isOver(next)) ending.current = recordEnd(next, announce);
    haptic.play();
    playSound('play');
    setScoring({ result, next, step: 0 });
  }, [run, busy, selected, slot, announce]);

  const discard = useCallback(() => {
    if (!run || busy || selected.length === 0 || run.discardsRemaining <= 0) return;
    let next: RunState;
    try {
      next = discardCards(data, run, selected);
    } catch {
      return setSelected([]); // a selection the rules don't allow (a card no longer in the hand): never crash the run
    }
    haptic.tap();
    playSound('discard');
    // Saved now, like a played hand: leaving mid-toss never undoes the discard.
    saveRun(next, slot);
    setTossing(selected);
    tossTimer.current = setTimeout(() => {
      tossTimer.current = null;
      setTossing([]);
      commit(next);
    }, TOSS_MS);
  }, [run, busy, selected, commit, slot]);

  const skipAnimation = useCallback(() => {
    if (scoring) commit(scoring.next);
  }, [scoring, commit]);

  const pickUpgrade = useCallback(
    (id: string | null) => {
      if (!run) return;
      haptic.play();
      if (id) playSound('upgrade');
      commit(chooseUpgrade(data, run, id));
    },
    [run, commit],
  );

  const restart = useCallback(async () => {
    setRunEnd(null);
    commit(await freshRun(challengeId));
  }, [commit, challengeId]);

  const preview = useMemo(
    () => (run && !busy && selected.length ? previewHand(data, run, selected) : null),
    [run, busy, selected],
  );

  return {
    data,
    /** Objectives just completed, newest last, for a short toast. */
    objectiveDone,
    dismissObjective,
    run,
    selected,
    preview,
    scoring,
    runEnd,
    busy,
    /** Cards being discarded, on their way off the hand. */
    tossing,
    playCost: run ? playCost(data, run) : 1,
    toggle,
    clearSelection: () => setSelected([]),
    play,
    discard,
    skipAnimation,
    pickUpgrade,
    restart,
  };
}
