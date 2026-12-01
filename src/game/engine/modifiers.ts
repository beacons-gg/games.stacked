import type {
  CardFilter,
  GameData,
  HandFilter,
  HandTypeId,
  PlayingCard,
  UpgradeDefinition,
  UpgradeEffect,
  VariantDefinition,
} from '../types';
import { isFaceCard } from './cards';

/** An effect together with the upgrade that contributes it. */
export interface ActiveEffect {
  upgrade: UpgradeDefinition;
  effect: UpgradeEffect;
}

export function getVariant(data: GameData, id: string): VariantDefinition {
  const found = data.variants.find((v) => v.id === id);
  if (!found) throw new Error(`Unknown variant: ${id}`);
  return found;
}

export function getUpgrade(data: GameData, id: string): UpgradeDefinition {
  const found = data.upgrades.find((u) => u.id === id);
  if (!found) throw new Error(`Unknown upgrade: ${id}`);
  return found;
}

/**
 * Flatten the owned upgrades, in acquisition order, into the effects that are
 * active. `copy_left` (Mirror) is replaced by the effects of the upgrade to its
 * left; it cannot copy another copier.
 */
export function resolveEffects(data: GameData, upgradeIds: readonly string[]): ActiveEffect[] {
  const upgrades = upgradeIds.map((id) => getUpgrade(data, id));
  const out: ActiveEffect[] = [];
  upgrades.forEach((upgrade, index) => {
    for (const effect of upgrade.effects) {
      if (effect.type !== 'copy_left') {
        out.push({ upgrade, effect });
        continue;
      }
      const left = upgrades[index - 1];
      if (!left) continue;
      for (const copied of left.effects) {
        if (copied.type !== 'copy_left') out.push({ upgrade, effect: copied });
      }
    }
  });
  return out;
}

export function matchesCard(card: PlayingCard, filter: CardFilter): boolean {
  if (filter.suits && !filter.suits.includes(card.suit)) return false;
  if (filter.ranks && !filter.ranks.includes(card.rank)) return false;
  if (filter.face !== undefined && isFaceCard(card) !== filter.face) return false;
  return true;
}

export function matchesHand(
  filter: HandFilter | undefined,
  handType: HandTypeId,
  cardsPlayed: number,
): boolean {
  if (!filter) return true;
  if (filter.handTypes && !filter.handTypes.includes(handType)) return false;
  if (filter.maxCardsPlayed !== undefined && cardsPlayed > filter.maxCardsPlayed) return false;
  if (filter.minCardsPlayed !== undefined && cardsPlayed < filter.minCardsPlayed) return false;
  return true;
}

/** Sum of a numeric rule modifier across active effects. */
export function sumRule(
  effects: readonly ActiveEffect[],
  type: 'flush_wildcards' | 'extra_play_cost',
): number {
  let total = 0;
  for (const { effect } of effects) {
    if (effect.type === type) total += effect.type === 'flush_wildcards' ? effect.count : effect.amount;
  }
  return total;
}
