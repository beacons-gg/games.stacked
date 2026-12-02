import { stackItems } from '@/beacon/stacks';
import { checkShares, CHECK_EVERY_MS } from '@/storage/shares';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useOnForeground } from './use-foreground';

/**
 * Looks for cards other players won from this phone's drops, for the app's
 * whole life: at launch, on every return to the app, and every few minutes
 * while it's open. A won card's Dealer copy joins the collection then
 * (checkShares, which throttles itself), and subscribeCardsWon hears of it.
 */
export function useShareWatch() {
  const check = () => void checkShares(stackItems).catch(() => {});
  useOnForeground(check);
  useEffect(() => {
    check();
    const timer = setInterval(() => AppState.currentState === 'active' && check(), CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, []);
}
