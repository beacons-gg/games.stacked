/**
 * Card packs: a definition says how many cards a pack holds and how likely
 * each rarity is; drawing one is deterministic from a seed, so reopening the
 * same pack shows the same cards. Packs are data: new ones (a seasonal pack,
 * a store pack later) are new definitions here, or later a signed catalogue
 * pushed from a server, with no engine change.
 */
import { cardFromId, Rng, seedToState, type GameData, type PlayingCard, type Rarity, type VariantDefinition } from '@/game';
import { DEFAULT_BACK } from '@/cosmetics/catalog';
import { cardsForVariant } from './deck';

export interface PackDefinition {
  id: string;
  name: string;
  /** Cards per pack. */
  cards: number;
  /** Relative chance of each rarity, per card. Rarities with no variants are skipped. */
  rarityWeights: Record<Rarity, number>;
  /** Which variants can appear (default: all). */
  variants?: string[];
  /** Bump when a pack's contents change, so a day's draw is recomputed from the new data. */
  version: number;
  /** Relative chance of each card back, per card (default: always Classic). */
  backWeights?: Record<string, number>;
}

/** About 1 in 6 cards comes with the Art Deco back. */
const PACK_BACKS = { 'back-classic': 5, 'back-deco': 1 };

/** The free pack, drawn on the device for Arcade decks: a new one 23 hours after opening one (src/storage/daily.ts). */
export const DAILY_PACK: PackDefinition = {
  id: 'daily',
  name: 'Daily Pack',
  cards: 3,
  // Per card: common 65%, uncommon 25%, rare 8%, epic 1.8%, legendary 0.2% (first tuning values).
  rarityWeights: { common: 650, uncommon: 250, rare: 80, epic: 18, legendary: 2 },
  version: 1,
  backWeights: PACK_BACKS,
};

/** One card, uncommon or better: the reward for a daily objective. */
export const REWARD_PACK: PackDefinition = {
  id: 'reward',
  name: 'Objective reward',
  cards: 1,
  rarityWeights: { common: 0, uncommon: 700, rare: 250, epic: 45, legendary: 5 },
  version: 1,
  backWeights: PACK_BACKS,
};

/** One card, rare or better: the reward for a harder achievement. */
export const REWARD_RARE_PACK: PackDefinition = {
  id: 'reward-rare',
  name: 'Achievement reward',
  cards: 1,
  rarityWeights: { common: 0, uncommon: 0, rare: 850, epic: 130, legendary: 20 },
  version: 1,
  backWeights: PACK_BACKS,
};

/** One face-down card for every card dropped in a stack (src/storage/shares.ts): a bit better than a daily-pack card. */
export const MYSTERY_PACK: PackDefinition = {
  id: 'mystery',
  name: 'Mystery card',
  cards: 1,
  rarityWeights: { common: 500, uncommon: 330, rare: 130, epic: 35, legendary: 5 },
  version: 1,
  backWeights: PACK_BACKS,
};

export const PACKS: PackDefinition[] = [DAILY_PACK, REWARD_PACK, REWARD_RARE_PACK, MYSTERY_PACK];

export function getPack(id: string): PackDefinition {
  const pack = PACKS.find((p) => p.id === id);
  if (!pack) throw new Error(`Unknown pack: ${id}`);
  return pack;
}

export interface PackCard {
  card: string;
  variant: string;
  rarity: Rarity;
  playing: PlayingCard;
  /** The card's back (a back cosmetic id). */
  back: string;
}

/**
 * A variant from `pool`: a rarity by weight (among those the pool has), then
 * one of its variants. Packs draw with it, and so does a Street Deal card kept
 * as a variant. Two draws from `rng`, always in this order: seeded packs rely on it.
 */
export function drawVariant(pool: readonly VariantDefinition[], weights: Record<Rarity, number>, rng: Rng): VariantDefinition {
  const rarities = (Object.keys(weights) as Rarity[]).filter((r) => weights[r] > 0 && pool.some((v) => v.rarity === r));
  const rarity = rarities[rng.weightedIndex(rarities.map((r) => weights[r]))];
  const options = pool.filter((v) => v.rarity === rarity);
  return options[rng.int(0, options.length - 1)];
}

/**
 * Draw a pack. Same seed, same cards. Never the same card twice in one pack
 * (a mix of ranks and suits), and a variant only lands on a card it can be on.
 */
export function drawPack(data: GameData, pack: PackDefinition, seed: string): PackCard[] {
  const rng = new Rng(seedToState(`${seed}:${pack.id}:v${pack.version}`));
  const pool = data.variants.filter((v) => !pack.variants || pack.variants.includes(v.id));
  const out: PackCard[] = [];
  for (let i = 0; i < pack.cards; i++) {
    const variant = drawVariant(pool, pack.rarityWeights, rng);
    const rarity = variant.rarity;
    const cards = cardsForVariant(data, variant.id).filter((c) => !out.some((o) => o.card === c.id));
    const pick = cards[rng.int(0, cards.length - 1)];
    out.push({ card: pick.id, variant: variant.id, rarity, playing: cardFromId(pick.id, variant.id)!, back: DEFAULT_BACK });
  }
  // Backs come from their own stream, so adding them never changed which cards a seed draws.
  const backs = Object.entries(pack.backWeights ?? {}).filter(([, w]) => w > 0);
  if (backs.length) {
    const backRng = new Rng(seedToState(`${seed}:${pack.id}:backs`));
    for (const c of out) c.back = backs[backRng.weightedIndex(backs.map(([, w]) => w))][0];
  }
  return out;
}

/** The player's day a moment falls in: their local date, "2026-11-25". Daily goals change with it. */
export function dailyPeriod(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** When the player's next day starts: their next local midnight (new daily goals). */
export function nextDailyReset(now: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

/** The day as builds before 2026-11-28 counted it (UTC), to carry today's goals over the switch. */
export function utcPeriod(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

