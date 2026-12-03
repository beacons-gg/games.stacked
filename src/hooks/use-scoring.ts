import type { RunState, ScoreResult } from '@/game';
import { playChip, playSound } from '@/audio/sfx';
import { haptic } from '@/utils/haptics';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Animation timings (ms). Kept short: runs are meant to be fast. */
const TIMING = { intro: 380, step: 210, total: 650 };

export interface ScoringAnimation {
  result: ScoreResult;
  next: RunState;
  /** Index into result.steps currently shown; steps.length means "total". */
  step: number;
}

/**
 * A played hand scoring on the table: one beat per step, each with its haptic
 * and sound, then the total. When it's over (or skipped), `onDone` gets the
 * run as it is after the hand. Shared by runs and Street Deal, so a hand feels
 * the same wherever it's played.
 */
export function useScoringSequence(onDone: (next: RunState) => void) {
  const [scoring, setScoring] = useState<ScoringAnimation | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The run a started hand hands over, until it has: a Skip tap racing the timer can't hand it over twice. */
  const pending = useRef<RunState | null>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const finish = useCallback(() => {
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setScoring(null);
    done.current(next);
  }, []);

  useEffect(() => {
    if (!scoring) return;
    const { step, result } = scoring;
    const last = result.steps.length;
    const delay = step === 0 ? TIMING.intro : step >= last ? TIMING.total : TIMING.step;
    timer.current = setTimeout(() => {
      if (step >= last) return finish();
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
    }, delay);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [scoring, finish]);

  /** Score a hand that was just played: `next` is the run after it. */
  const start = useCallback((result: ScoreResult, next: RunState) => {
    pending.current = next;
    setScoring({ result, next, step: 0 });
  }, []);

  return { scoring, start, skip: finish };
}

/** What the table and the special cards show while a hand scores: the step now, and the cards on the table. */
export function scoringView(scoring: ScoringAnimation | null) {
  if (!scoring) return { step: null, played: new Set<string>(), done: false };
  const { result } = scoring;
  return {
    step: result.steps[Math.min(scoring.step, result.steps.length - 1)],
    played: new Set(result.played.map((c) => c.id)),
    done: scoring.step >= result.steps.length,
  };
}
