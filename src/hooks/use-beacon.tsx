import {
  createNativeIdentity,
  createVaultIdentity,
  identityNeedsPassphrase,
  importVaultIdentity,
  probeIdentity,
  restoreNativeIdentity,
  revealNativePhrase,
  sessionExpiring,
  unlockVaultIdentity,
  type IdentityStatus,
} from '@/beacon/identity';
import { syncCollection } from '@/beacon/challenges';
import { deleteIdentity, type DeleteResult } from '@/beacon/delete-identity';
import { clearNotifications } from '@/notifications';
import { restartApp } from '@/utils/restart';
import { getProfile } from '@/beacon/profiles';
import type { Wallet } from '@beaconsgg/identity';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

interface BeaconContextValue {
  /** 'deleted': the player deleted their identity and the app is starting again (or must be reopened). */
  status: IdentityStatus | 'unknown' | 'working' | 'deleted';
  wallet: Wallet | null;
  error: string | null;
  needsPassphrase: boolean;
  /** Look up the identity (cheap on web; reads secure storage on native). Called lazily by World UI. */
  probe: () => Promise<void>;
  createNative: () => Promise<void>;
  /** Web: returns the recovery phrase, shown to the player exactly once. */
  createWithPassphrase: (passphrase: string) => Promise<string | null>;
  unlock: (passphrase: string) => Promise<boolean>;
  /**
   * Switch to the identity a recovery phrase belongs to, replacing the one on
   * this device (web: also needs a passphrase to encrypt it in this browser).
   */
  restore: (mnemonic: string, passphrase?: string) => Promise<boolean>;
  /** Native: this device's recovery phrase for a backup; null on web (shown once, at creation). */
  revealPhrase: () => Promise<string | null>;
  /** The wallet if usable now; null (and status → locked) if its session is about to expire. */
  requireWallet: () => Wallet | null;
  /** A server refused a signature (SessionExpiredError): on web, lock so the player unlocks again. */
  sessionExpired: () => void;
  /** Delete this identity and everything with it (beacon/delete-identity.ts), then start the app again. */
  deleteIdentity: (evenIfNotCleared?: boolean) => Promise<DeleteResult>;
}

const BeaconContext = createContext<BeaconContextValue | null>(null);

/**
 * The player's Beacon identity for the whole app. Nothing happens until UI
 * calls `probe()` (Home does, without waiting): the Arcade never waits on
 * Beacon. On a phone, the first probe creates an identity if there is none.
 */
export function BeaconProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<BeaconContextValue['status']>('unknown');
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const probing = useRef<Promise<void> | null>(null);

  const ready = useCallback((w: Wallet) => {
    setWallet(w);
    setStatus('ready');
  }, []);

  const statusRef = useRef(status);
  useEffect(() => {
    if (status !== 'working') statusRef.current = status;
  }, [status]);

  const run = useCallback(async <T,>(fn: () => Promise<T>, fallback: T): Promise<T> => {
    // A failed action (say, a mistyped recovery phrase) leaves the identity as it was.
    const before = statusRef.current === 'unknown' ? 'none' : statusRef.current;
    setError(null);
    setStatus('working');
    try {
      return await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus((s) => (s === 'working' ? before : s));
      return fallback;
    }
  }, []);

  const probe = useCallback(() => {
    if (!probing.current) {
      probing.current = probeIdentity()
        .then(async (r) => {
          // Phones get an identity on first launch, silently (keys in the keychain, no prompt), so
          // everyone can join the World and keep a profile. A browser needs a passphrase, so it asks.
          if (r.status === 'none' && !identityNeedsPassphrase) {
            const w = await createNativeIdentity().catch(() => null);
            if (w) return ready(w);
          }
          setWallet(r.wallet);
          setStatus(r.status);
        })
        .catch((err) => {
          probing.current = null; // try again next time rather than caching the failure
          setError(String(err));
          setStatus('none');
        });
    }
    return probing.current;
  }, [ready]);


  /** After restoring or switching: bring this identity's cards into the local cache. */
  const restored = useCallback(
    (w: Wallet) => {
      ready(w);
      syncCollection(w).catch(() => {});
      getProfile(w.account.did, 0); // they may already have a name and avatar from another device or game
    },
    [ready],
  );

  const lockExpired = useCallback(() => {
    setWallet(null);
    setStatus('locked');
    setError('Your session expired. Unlock again to continue.');
  }, []);

  const value = useMemo<BeaconContextValue>(() => {
    const requireWallet = () => {
      if (!wallet || status !== 'ready') return null;
      if (sessionExpiring(wallet)) {
        lockExpired();
        return null;
      }
      return wallet;
    };
    return {
      status,
      wallet,
      error,
      needsPassphrase: identityNeedsPassphrase,
      probe,
      createNative: () => run(async () => ready(await createNativeIdentity()), undefined),
      createWithPassphrase: (passphrase) =>
        run(async () => {
          const { mnemonic, wallet: w } = await createVaultIdentity(passphrase);
          ready(w);
          return mnemonic;
        }, null),
      unlock: (passphrase) =>
        run(async () => {
          const { wallet: w, wrongPassphrase } = await unlockVaultIdentity(passphrase);
          if (w) {
            ready(w);
            return true;
          }
          setStatus('locked');
          setError(wrongPassphrase ? 'Wrong passphrase.' : 'Could not unlock.');
          return false;
        }, false),
      restore: (mnemonic, passphrase) =>
        run(async () => {
          restored(identityNeedsPassphrase ? await importVaultIdentity(mnemonic, passphrase ?? '') : await restoreNativeIdentity(mnemonic));
          return true;
        }, false),
      revealPhrase: async () => (identityNeedsPassphrase ? null : revealNativePhrase()),
      requireWallet,
      // Native device keys don't expire, so there's nothing to unlock there.
      sessionExpired: () => identityNeedsPassphrase && lockExpired(),
      deleteIdentity: async (evenIfNotCleared) => {
        // requireWallet locks an expiring web session, so the unlock form shows above.
        const r = await deleteIdentity(requireWallet(), evenIfNotCleared);
        if (r === 'deleted') {
          // The root layout swaps the whole app for a "deleted" screen, so nothing runs on the old
          // identity's state; if the restart fails the player reopens STACKED from there.
          setWallet(null);
          setStatus('deleted');
          await clearNotifications().catch(() => {});
          await restartApp().catch(() => {});
        }
        return r;
      },
    };
  }, [status, wallet, error, probe, run, ready, restored, lockExpired]);

  return <BeaconContext.Provider value={value}>{children}</BeaconContext.Provider>;
}

export function useBeacon(): BeaconContextValue {
  const ctx = useContext(BeaconContext);
  if (!ctx) throw new Error('useBeacon outside BeaconProvider');
  return ctx;
}
