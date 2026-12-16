import { nextDailyReset } from '@/collection/packs';
import { useNow } from '@/hooks/use-now';
import { addChallengeStarts } from '@/storage/challenge-starts';
import { plural } from '@/utils/names';
import { formatDurationShort, roomStarts, runsLeftToday, type ChallengeDefinition, type ChallengeRoomState, type ChallengeStart } from '@/world';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Screen } from './layout';
import { Button } from './ui';

/** Today's challenge runs, in the shape of a Button's `pips`. */
export interface RunsLeft {
  left: number;
  total: number;
  /** Until the next runs, at local midnight. */
  resetsInMs: number;
}

/** Back to the challenge screen already in the stack (or open it), never a second copy. */
export function backToChallenge(id: string) {
  router.dismissTo({ pathname: '/challenge/[id]', params: { id } });
}

/** The challenge's payout ("The house pays out"): its card to claim, or to play for. */
export function openPayout(id: string) {
  router.push({ pathname: '/payout/[id]', params: { id } });
}

/** A button's sublabel beside its pips: "2 of 3 runs left today", or when the next runs come. */
export function runsLeftWords(runs: RunsLeft): string {
  return runs.left
    ? `${runs.left} of ${plural(runs.total, 'run', 'runs')} left today`
    : `${runs.total} new runs in ${formatDurationShort(runs.resetsInMs)}`;
}

/**
 * Today's challenge runs: null while loading, or when the challenge has no
 * daily limit. With the room and the player's identity, runs they already
 * added from elsewhere (another phone, before a reinstall) count too.
 */
export function useRunsLeft(def: ChallengeDefinition | undefined, room?: ChallengeRoomState | null, myDid?: string | null): RunsLeft | null {
  const total = def?.contribution.runsPerDay;
  const [starts, setStarts] = useState<ChallengeStart[] | null>(null);
  // The player's runs in the room, as a key: the room object changes on every live update, these rarely do.
  const fromRoom = useMemo(() => JSON.stringify(def && total ? roomStarts(def, room, myDid ?? null) : []), [def, total, room, myDid]);
  // Read with those merged in, through the same queue that starts runs.
  useFocusEffect(
    useCallback(() => {
      if (!total) return;
      let live = true;
      addChallengeStarts(JSON.parse(fromRoom) as ChallengeStart[]).then((all) => live && setStarts(all));
      return () => {
        live = false;
      };
    }, [total, fromRoom]),
  );
  // Ticks, so the day's runs come back at midnight on an open screen.
  const now = useNow(60_000);
  if (!def || !total || !starts) return null;
  return { left: runsLeftToday(def, starts, now) ?? total, total, resetsInMs: nextDailyReset(now) - now };
}

/** A new challenge run was asked for with none left today (an old link, a second tap). */
export function OutOfRuns({ def }: { def: ChallengeDefinition }) {
  const runs = useRunsLeft(def);
  return (
    <Screen
      kicker={def.title.toUpperCase()}
      title="Back tomorrow"
      intro={`You’ve played today’s ${def.contribution.runsPerDay ?? ''} challenge runs.${runs ? ` ${runsLeftWords(runs)}.` : ''}`}
    >
      <Button label="BACK TO THE CHALLENGE" onPress={() => backToChallenge(def.id)} />
    </Screen>
  );
}
