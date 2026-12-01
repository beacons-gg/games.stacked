import type { GameData } from '../types';
import { getUpgrade } from './modifiers';
import { Rng } from './random';

/**
 * Draw an upgrade offer without repeats. Owned upgrades are excluded, weights
 * come from rarity, and upgrades sharing a tag with the current build are
 * boosted by rules.synergyWeight so builds can come together.
 */
export function drawUpgradeOffer(
  data: GameData,
  owned: readonly string[],
  rngState: number,
): { offer: string[]; rngState: number } {
  const rng = new Rng(rngState);
  const { rarityWeights, synergyWeight, upgradeOfferSize } = data.rules;
  const ownedTags = new Set(owned.flatMap((id) => getUpgrade(data, id).tags));
  const pool = data.upgrades.filter((u) => !owned.includes(u.id));
  const offer: string[] = [];

  while (offer.length < upgradeOfferSize && pool.length > 0) {
    const weights = pool.map((u) => {
      const synergy = u.tags.some((t) => ownedTags.has(t)) ? synergyWeight : 1;
      return rarityWeights[u.rarity] * synergy;
    });
    const index = rng.weightedIndex(weights);
    if (index < 0) break;
    offer.push(pool[index].id);
    pool.splice(index, 1);
  }
  return { offer, rngState: rng.state };
}
