import { discoverCaches } from '@/beacon/caches';
import { discoverStacks } from '@/beacon/stacks';
import { entryKey, ownedKeys } from '@/collection/deck';
import { DEFAULT_GAME_DATA as data } from '@/game';
import { loadArea } from '@/location/area';
import { loadAllCards } from '@/storage/collection';
import { playingCardOf } from '@/world';
import { useFocusEffect } from 'expo-router';
import { openTab } from '@/utils/navigation';
import { useCallback, useState } from 'react';
import { Badge, Tile } from './layout';
import { plural } from '@/utils/names';

interface Nearby {
  stacks: number;
  /** Cards in nearby stacks the player doesn't have yet. */
  newCards: number;
  /** Caches near you with a card left for you. */
  caches: number;
}

/**
 * Home's way into Discover, saying what's actually around: stacks (and how
 * many cards in them you don't have) and caches with a card for you. Only
 * once the player has shared a location; nothing is asked for here.
 */
export function DiscoverTile({ myDid }: { myDid: string | null }) {
  const [nearby, setNearby] = useState<Nearby | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const area = await loadArea();
        if (!area?.fromDevice) return;
        const [stacks, caches, cards] = await Promise.all([
          discoverStacks(area, myDid).catch(() => []),
          discoverCaches(area, myDid).catch(() => []),
          loadAllCards(),
        ]);
        const mine = ownedKeys(data, cards);
        const newCards = new Set(
          stacks.flatMap((s) => s.cards.map((c) => entryKey(playingCardOf(c.card).id, c.card.variant, c.card.back))).filter((k) => !mine.has(k)),
        ).size;
        if (!cancelled) setNearby({ stacks: stacks.length, newCards, caches: caches.filter((c) => !c.mine && c.left > 0).length });
      })();
      return () => {
        cancelled = true;
      };
    }, [myDid]),
  );

  const parts = nearby ? [nearby.stacks && plural(nearby.stacks, 'stack', 'stacks'), nearby.caches && plural(nearby.caches, 'cache', 'caches')].filter(Boolean) : [];
  const detail = !nearby
    ? 'Stacks of cards players dropped, caches to claim, and the map'
    : parts.length
      ? `${parts.join(' and ')} near you`
      : 'Nothing near you yet. Drop a spare card to start a stack.';
  return (
    <Tile
      title="Discover"
      detail={detail}
      badge={nearby?.newCards ? <Badge label={`${nearby.newCards} NEW CARD${nearby.newCards === 1 ? '' : 'S'}`} /> : undefined}
      onPress={() => openTab('/discover')}
    />
  );
}
