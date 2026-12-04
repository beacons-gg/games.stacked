import type { GameData, UpgradeDefinition } from '../types';
import { getUpgrade } from './modifiers';
import { Rng } from './random';

/**
 * Bonus cards as draw entries: each on its own, except a family (the four
 * suit cards), which is one entry. Families keep the place of their first member.
 */
export function upgradeEntries(pool: readonly UpgradeDefinition[]): UpgradeDefinition[][] {
  const entries: UpgradeDefinition[][] = [];
  const families = new Map<string, UpgradeDefinition[]>();
  for (const u of pool) {
    const family = u.family ? families.get(u.family) : undefined;
    if (family) family.push(u);
    else {
      entries.push([u]);
      if (u.family) families.set(u.family, entries[entries.length - 1]);
    }
  }
  return entries;
}

/** Draw an entry by weight, then one of its members at random. Null for an empty pool. */
export function drawEntry(rng: Rng, entries: readonly UpgradeDefinition[][], weight: (entry: UpgradeDefinition[]) => number): { index: number; upgrade: UpgradeDefinition } | null {
  const index = rng.weightedIndex(entries.map(weight));
  if (index < 0) return null;
  const members = entries[index];
  return { index, upgrade: members.length === 1 ? members[0] : members[rng.int(0, members.length - 1)] };
}

/**
 * Draw an upgrade offer without repeats. Owned upgrades are excluded, weights
 * come from rarity, and upgrades sharing a tag with the current build are
 * boosted by rules.synergyWeight so builds can come together. A family is
 * drawn as one card (at most one of it per offer), and its own members don't
 * boost it: holding Wildfire doesn't make Diamond Cut likelier.
 */
export function drawUpgradeOffer(
  data: GameData,
  owned: readonly string[],
  rngState: number,
): { offer: string[]; rngState: number } {
  const rng = new Rng(rngState);
  const { rarityWeights, synergyWeight, upgradeOfferSize } = data.rules;
  const held = owned.map((id) => getUpgrade(data, id));
  const entries = upgradeEntries(data.upgrades.filter((u) => !owned.includes(u.id)));
  const weight = (entry: UpgradeDefinition[]) => {
    const family = entry[0].family;
    const tags = new Set(held.filter((h) => !family || h.family !== family).flatMap((h) => h.tags));
    const synergy = entry.some((u) => u.tags.some((t) => tags.has(t))) ? synergyWeight : 1;
    return rarityWeights[entry[0].rarity] * synergy;
  };
  const offer: string[] = [];

  while (offer.length < upgradeOfferSize && entries.length > 0) {
    const drawn = drawEntry(rng, entries, weight);
    if (!drawn) break;
    offer.push(drawn.upgrade.id);
    entries.splice(drawn.index, 1);
  }
  return { offer, rngState: rng.state };
}
