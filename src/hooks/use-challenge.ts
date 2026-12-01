import { challengeHostLabel, readChallengeRoom, subscribeChallenge } from '@/beacon/challenges';
import { summarizeChallenge, type ChallengeDefinition, type ChallengeProgress, type ChallengeRoomState } from '@/world';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface LiveChallenge {
  progress: ChallengeProgress | null;
  /** 'connecting' until the first read; 'offline' if Beacon can't be reached; 'missing' if the room isn't placed. */
  state: 'connecting' | 'live' | 'offline' | 'missing';
  /** Bumps on every live change, for "it just moved" animations. */
  pulse: number;
  /** The raw room state, for the activity feed. */
  roomState: ChallengeRoomState | null;
  /** "Server name · host" where the shared state lives. */
  hostLabel: string | null;
  refresh: () => Promise<void>;
}

/** A challenge's shared progress, read once and then kept current by live updates (no polling). */
export function useChallenge(def: ChallengeDefinition | undefined, myDid: string | null): LiveChallenge {
  const [progress, setProgress] = useState<ChallengeProgress | null>(null);
  const [state, setState] = useState<LiveChallenge['state']>('connecting');
  const [pulse, setPulse] = useState(0);
  const [roomState, setRoomState] = useState<ChallengeRoomState | null>(null);
  const [hostLabel, setHostLabel] = useState<string | null>(null);
  const did = useRef(myDid);
  const lastState = useRef<Parameters<typeof summarizeChallenge>[1]>(null);
  const lastVersion = useRef(-1);

  const refresh = useCallback(async () => {
    if (!def) return;
    try {
      const data = await readChallengeRoom(def);
      if (!data) {
        setState('missing');
        return;
      }
      // Overlapping reads can finish out of order: never let an older room overwrite a newer one.
      if (data.room.version < lastVersion.current) return;
      lastVersion.current = data.room.version;
      lastState.current = data.state;
      setRoomState(data.state);
      setProgress(summarizeChallenge(def, data.state, did.current));
      setState('live');
    } catch {
      setState('offline');
    }
  }, [def]);

  // Re-summarize when the player's identity becomes known.
  useEffect(() => {
    did.current = myDid;
    if (def && lastState.current) setProgress(summarizeChallenge(def, lastState.current, myDid));
  }, [def, myDid]);

  useEffect(() => {
    if (!def) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const first = setTimeout(refresh, 0);
    challengeHostLabel(def)
      .then((label) => !cancelled && setHostLabel(label))
      .catch(() => {});
    let retry: ReturnType<typeof setTimeout> | null = null;
    // If Beacon can't be reached yet, keep trying (5 s, 10 s, … up to a minute) so the screen comes alive by itself.
    const connect = (attempt: number) =>
      subscribeChallenge(def, () => {
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => {
          setPulse((p) => p + 1);
          refresh();
        }, 150);
      })
        .then((unsub) => {
          if (cancelled) return unsub();
          stop = unsub;
          if (attempt > 0) refresh();
        })
        .catch(() => {
          if (cancelled) return;
          setState('offline');
          retry = setTimeout(() => connect(attempt + 1), Math.min(60_000, 5_000 * 2 ** attempt));
        });
    connect(0);
    return () => {
      cancelled = true;
      clearTimeout(first);
      if (debounce) clearTimeout(debounce);
      if (retry) clearTimeout(retry);
      stop?.();
    };
  }, [def, refresh]);

  return { progress, state, pulse, roomState, hostLabel, refresh };
}
