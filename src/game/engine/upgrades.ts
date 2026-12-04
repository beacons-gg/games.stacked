import { RARITY_ORDER, type GameData } from '../types';
import { getUpgrade } from './modifiers';
import { Rng } from './random';

/**
 * Draw an upgrade offer without repeats. Owned upgrades are excluded, weights
 * come from rarity, and upgrades sharing a tag with the current build are
 * boosted by rules.synergyWeight so builds can come together.
 *
 * `boost` (a Glass card shattered) raises the offer's lowest rarity by that
 * many of the rarities bonus cards come in: 1 leaves out the commons. When
 * too few cards are left at or above it, the rest of the offer comes from below.
 */
export function drawUpgradeOffer(
  data: GameData,
  owned: readonly string[],
  rngState: number,
  boost = 0,
): { offer: string[]; rngState: number } {
  const rng = new Rng(rngState);
  const { rarityWeights, synergyWeight, upgradeOfferSize } = data.rules;
  const ownedTags = new Set(owned.flatMap((id) => getUpgrade(data, id).tags));
  const all = data.upgrades.filter((u) => !owned.includes(u.id));
  const tiers = RARITY_ORDER.filter((r) => data.upgrades.some((u) => u.rarity === r));
  const floor = RARITY_ORDER.indexOf(tiers[Math.min(boost, tiers.length - 1)]);
  const raised = all.filter((u) => RARITY_ORDER.indexOf(u.rarity) >= floor);
  const below = all.filter((u) => RARITY_ORDER.indexOf(u.rarity) < floor);
  const offer: string[] = [];
  const draw = (pool: typeof all) => {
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
  };
  draw(raised);
  draw(below);
  return { offer, rngState: rng.state };
}
