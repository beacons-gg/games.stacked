import { sealFor, type Holdings, type Seal, type SealCard } from '@/collection/seals';
import { loadHoldings } from '@/storage/collection';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

/** The seal on a card the player could get (null until their cards are loaded). Their cards are read each time the screen comes into view. */
export function useSealFor(): (card: SealCard) => Seal | null {
  const [holdings, setHoldings] = useState<Holdings | null>(null);
  useFocusEffect(
    useCallback(() => {
      loadHoldings().then(setHoldings);
    }, []),
  );
  return (card) => (holdings ? sealFor(holdings, card) : null);
}
