import { activeBacks, activeDeck, swapCopy, toggleCopy, type DeckCopy, type SlotChange } from '@/collection/deck';
import { DEFAULT_GAME_DATA as data, type DeckVariants, type PlayingCard } from '@/game';
import { frameOfCard, loadAllCards, loadCopiesEver, subscribeCards, type OwnedCard } from '@/storage/collection';
import { loadDeck, loadDeckBacks, saveDeckAndBacks, subscribeDeckReplaced } from '@/storage/deck';
import { haptic } from '@/utils/haptics';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

/**
 * The player's Arcade deck for a screen that edits it (the Collection, Card
 * details): what they own, the deck and its backs (loaded on focus), and
 * the edits. A card that doesn't fit opens the swap sheet: spread `sheet`
 * into a DeckSwapSheet.
 */
export function useArcadeDeck({ onSwapped }: { onSwapped?: (copy: DeckCopy) => void } = {}) {
  /** null until loaded. */
  const [owned, setOwned] = useState<OwnedCard[] | null>(null);
  const [deck, setDeck] = useState<DeckVariants>({});
  const [backs, setBacks] = useState<Record<string, string>>({});
  const [copiesEver, setCopiesEver] = useState<Record<string, number>>({});
  const [incoming, setIncoming] = useState<DeckCopy | null>(null);

  const load = useCallback(() => {
    Promise.all([loadDeck(), loadAllCards(), loadDeckBacks()]).then(([saved, cards, savedBacks]) => {
      const d = activeDeck(data, saved, cards);
      setOwned(cards);
      setDeck(d);
      setBacks(activeBacks(data, d, savedBacks, cards));
      loadCopiesEver().then(setCopiesEver);
    });
  }, []);
  // Cards can arrive while the screen is shown (a Dealer copy, a backup), and a backup can bring
  // another phone's deck: show them, and build the next edit on them. Hidden (another tab, a
  // screen over it), it only catches up when shown again.
  useFocusEffect(
    useCallback(() => {
      load();
      const stops = [subscribeCards(load), subscribeDeckReplaced(load)];
      return () => stops.forEach((stop) => stop());
    }, [load]),
  );

  const save = (next: DeckVariants, nextBacks: Record<string, string>) => {
    setDeck(next);
    setBacks(nextBacks);
    saveDeckAndBacks(next, nextBacks);
  };

  /** Put this copy in or take it out. 'full': the swap sheet is open. */
  const toggle = (copy: DeckCopy): SlotChange => {
    const r = toggleCopy(data, deck, backs, copy);
    if (r.change === 'full') {
      haptic.fail();
      setIncoming(copy);
    } else {
      haptic.select();
      save(r.deck, r.backs);
    }
    return r.change;
  };

  const swap = (out: string) => {
    if (!incoming) return;
    const r = swapCopy(deck, backs, out, incoming);
    haptic.select();
    save(r.deck, r.backs);
    setIncoming(null);
    onSwapped?.(incoming);
  };

  const frameOf = (card: PlayingCard) => frameOfCard(copiesEver, card);

  return {
    owned,
    deck,
    backs,
    copiesEver,
    frameOf,
    toggle,
    sheet: { incoming, deck, backs, frameOf, onPick: swap, onClose: () => setIncoming(null) },
  };
}
