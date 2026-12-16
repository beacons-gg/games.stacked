import {
  chooseUpgrade,
  createRun,
  DEFAULT_GAME_DATA,
  discardCards,
  playCost,
  playHand,
  previewHand,
  type RunState,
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
import { startChallengeRun } from '@/storage/challenge-starts';
import { nextAttempt, queueRaidScore, recordWinForPass } from '@/storage/raids';
import { recordStackWin } from '@/storage/stack-wins';
import { playSound, preloadSounds } from '@/audio/sfx';
import { useScoringSequence } from './use-scoring';
import { useObjectiveQueue, useSelection } from './use-selection';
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

/** Whether a fresh run may start: a challenge with runs a day uses one now, if today has one left. */
async function mayStart(run: RunState): Promise<boolean> {
  const def = run.challenge ? getChallenge(run.challenge.id) : undefined;
  return !def?.contribution.runsPerDay || startChallengeRun(def, run.id, run.stats.startedAt);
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
  const { selected, setSelected, toggle: toggleCard, clear: clearSelection } = useSelection(data.rules.maxCardsPerPlay);
  const [runEnd, setRunEnd] = useState<RunEnd | null>(null);
  /** A new challenge run was asked for, but today's runs are used up. */
  const [outOfRuns, setOutOfRuns] = useState(false);
  /** Bonus cards on offer that the player had never met. */
  const [freshOffer, setFreshOffer] = useState<string[]>([]);
  const objectives = useObjectiveQueue();
  const announce = objectives.announce;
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
      if (!saved && !(await mayStart(next))) {
        if (!cancelled) setOutOfRuns(true);
        return;
      }
      // A run that used one of the day's runs is kept, even if the screen has gone meanwhile.
      const saving = saved ? null : saveRun(next, slot);
      if (cancelled) return;
      setRun(next);
      if (saving) {
        await saving;
        if (!cancelled) router.setParams({ mode: 'continue' });
      }
      if (next.offer) {
        const fresh = await noteOffer(next.offer);
        if (!cancelled) setFreshOffer(fresh);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slot, challengeId]);

  useEffect(() => {
    preloadSounds();
  }, []);

  const commit = useCallback((next: RunState) => {
    setSelected([]);
    setRun(next);
    saveRun(next, slot);
    if (next.phase === 'choosing_upgrade') {
      haptic.success();
      playSound('clear');
      setFreshOffer([]);
      if (next.offer) noteOffer(next.offer).then(setFreshOffer);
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
  }, [slot, announce, setSelected]);

  // A played hand scores on the table, then the run moves on.
  const { scoring, start: startScoring, skip: skipAnimation } = useScoringSequence(commit);

  // Discarded cards fly off before the hand refills (src/components/hand-card.tsx).
  const [tossing, setTossing] = useState<string[]>([]);
  const tossTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (tossTimer.current) clearTimeout(tossTimer.current);
  }, []);

  const busy = scoring !== null || tossing.length > 0;

  const toggle = useCallback(
    (id: string) => {
      if (!busy && run?.phase === 'playing') toggleCard(id);
    },
    [busy, run?.phase, toggleCard],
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
    startScoring(result, next);
  }, [run, busy, selected, setSelected, slot, announce, startScoring]);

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
  }, [run, busy, selected, setSelected, commit, slot]);

  const pickUpgrade = useCallback(
    (id: string | null) => {
      if (!run) return;
      haptic.play();
      if (id) playSound('upgrade');
      commit(chooseUpgrade(data, run, id));
    },
    [run, commit],
  );

  // One restart at a time: a double tap must not use two of the day's challenge runs.
  const restarting = useRef(false);
  const restart = useCallback(async () => {
    if (restarting.current) return;
    restarting.current = true;
    try {
      const next = await freshRun(challengeId);
      if (!(await mayStart(next))) return setOutOfRuns(true);
      setRunEnd(null);
      commit(next);
    } finally {
      restarting.current = false;
    }
  }, [commit, challengeId]);

  const preview = useMemo(
    () => (run && !busy && selected.length ? previewHand(data, run, selected) : null),
    [run, busy, selected],
  );

  return {
    data,
    /** Objectives just completed, newest last, for a short toast. */
    objectiveDone: objectives.queue,
    dismissObjective: objectives.dismiss,
    run,
    selected,
    preview,
    scoring,
    runEnd,
    freshOffer,
    busy,
    /** Cards being discarded, on their way off the hand. */
    tossing,
    playCost: run ? playCost(data, run) : 1,
    toggle,
    clearSelection,
    play,
    discard,
    skipAnimation,
    pickUpgrade,
    restart,
    outOfRuns,
  };
}
