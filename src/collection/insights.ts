/**
 * What a card variant is good for, for the Card details screen. Everything is
 * derived from the game data and the real scoring engine, so it stays true
 * when balance changes:
 *
 *  - examples: the same hands scored with the plain card and with this one;
 *  - special cards that this card triggers or that make it stronger;
 *  - objectives it counts toward;
 *  - where cards of this variant come from (pack odds);
 *  - a short tip on how to play the variant.
 */
import {
  cardFromId,
  cardLabel,
  evaluateHand,
  getVariant,
  matchesCard,
  rankLabel,
  scoreHand,
  SUITS,
  suitSymbol,
  type GameData,
  type HandTypeId,
  type PlayingCard,
  type Rank,
  type UpgradeDefinition,
} from '@/game';
import type { ObjectiveDefinition } from '@/progress/objectives';
import type { PackDefinition } from './packs';

export interface ScoreExample {
  hand: HandTypeId;
  /** "Pair of 7s", "Flush of ♥" */
  label: string;
  plain: number;
  boosted: number;
  /** Chance effects (Lucky): the average over many hands, not one roll. */
  average: boolean;
}

export interface UpgradeSynergy {
  upgrade: UpgradeDefinition;
  why: string;
}

export interface CardInsights {
  examples: ScoreExample[];
  upgrades: UpgradeSynergy[];
  objectives: ObjectiveDefinition[];
  tip: string | null;
}

const TIPS: Record<string, string> = {
  brass: 'Chips: worth most in hands that already have a high multiplier.',
  neon: 'Big chips: worth most in hands that already have a high multiplier, like Flushes and Full Houses.',
  copper: 'The multiplier works on all your chips, so it grows with the size of the hand.',
  foil: 'The multiplier works on all your chips, so it grows with the size of the hand.',
  holo: 'Chips and multiplier: good in any hand.',
  lucky: 'Half the time it scores twice, along with any bonus card it triggers.',
  glass: 'Breaking it pays: when it shatters, the next bonus cards you’re offered skip the commons. Play it early in a run.',
  royal: 'Only on Jacks, Queens and Kings. Pairs well with face-card bonus cards.',
  inferno: 'Wants company: the more hearts score with it, the bigger it gets. Build toward ♥ Flushes.',
  gilded: 'Multiplies your whole hand: the bigger the hand, the more it adds.',
};

const RANK_PLURALS: Partial<Record<Rank, string>> = { 11: 'Jacks', 12: 'Queens', 13: 'Kings', 14: 'Aces' };

const NO_UPGRADES = { upgrades: [] as string[], discardedThisRound: 0, discardedSinceLastHand: false, roundsCleared: 0 };
const SAMPLES = 200;

function hasChance(data: GameData, variant: string) {
  return getVariant(data, variant).effects.some((e) => e.type === 'retrigger_chance');
}

/** Score a hand, averaged over many rolls if anything in it is random. */
function score(data: GameData, cards: PlayingCard[], random: boolean): number {
  if (!random) return scoreHand(data, cards, { ...NO_UPGRADES, rngState: 1 }).score;
  let total = 0;
  for (let i = 1; i <= SAMPLES; i++) total += scoreHand(data, cards, { ...NO_UPGRADES, rngState: i * 7919 }).score;
  return Math.round(total / SAMPLES);
}

/** Pair, three of a kind (the card plus plain cards of its rank) and a flush (plain cards of its suit). */
function exampleHands(card: PlayingCard): { hand: HandTypeId; label: string; others: PlayingCard[] }[] {
  const sameRank = SUITS.filter((s) => s !== card.suit).map((s) => cardFromId(`${rankLabel(card.rank)}${s[0]}`)!);
  const plural = RANK_PLURALS[card.rank] ?? `${card.rank}s`;
  // Spread-out ranks, so the flush is never also a straight.
  const flushRanks = ([2, 4, 6, 9, 11, 13, 3, 5, 8, 10, 12, 14] as Rank[]).filter((r) => r !== card.rank);
  let flush: PlayingCard[] = [];
  for (let start = 0; start + 4 <= flushRanks.length; start++) {
    const others = flushRanks.slice(start, start + 4).map((r) => cardFromId(`${rankLabel(r)}${card.suit[0]}`)!);
    if (evaluateHand([card, ...others]).handType === 'flush') {
      flush = others;
      break;
    }
  }
  return [
    { hand: 'pair', label: `Pair of ${plural}`, others: sameRank.slice(0, 1) },
    { hand: 'three_of_a_kind', label: `Three ${plural}`, others: sameRank.slice(0, 2) },
    { hand: 'flush', label: `Flush of ${suitSymbol(card.suit)}`, others: flush },
  ];
}

export function scoreExamples(data: GameData, card: string, variant: string): ScoreExample[] {
  const plain = cardFromId(card)!;
  const boosted = cardFromId(card, variant)!;
  const random = hasChance(data, variant);
  return exampleHands(plain)
    .filter((h) => h.others.length)
    .map((h) => ({
      hand: h.hand,
      label: h.label,
      plain: score(data, [plain, ...h.others], false),
      boosted: score(data, [boosted, ...h.others], random),
      average: random,
    }));
}

/** Special cards this card triggers, or that make its variant stronger. */
export function upgradeSynergies(data: GameData, card: string, variant: string): UpgradeSynergy[] {
  const c = cardFromId(card, variant)!;
  const v = getVariant(data, variant);
  const label = cardLabel(c);
  const out: UpgradeSynergy[] = [];
  for (const u of data.upgrades) {
    for (const e of u.effects) {
      if ((e.type === 'card_mult' || e.type === 'card_chips' || e.type === 'card_chip_factor') && matchesCard(c, e.filter)) {
        const lucky = v.effects.some((x) => x.type === 'retrigger_chance');
        out.push({ upgrade: u, why: `Your ${label} triggers it every time it scores${lucky ? ', twice when Lucky hits' : ''}.` });
        break;
      }
      if (e.type === 'retrigger') {
        const xmult = v.effects.find((x) => x.type === 'card_xmult');
        out.push({
          upgrade: u,
          why: xmult
            ? `Play it last: it scores two more times, and its ×${xmult.factor} applies each time.`
            : `Play it last: it scores two more times, with its ${v.name} bonus each time.`,
        });
        break;
      }
      if (e.type === 'flush_wildcards' && v.effects.some((x) => x.type === 'mult_per_other_scoring_suit')) {
        out.push({ upgrade: u, why: `Makes ${suitSymbol(c.suit)} Flushes easier, where this card is strongest.` });
        break;
      }
    }
  }
  return out;
}

/** Objectives and achievements this card counts toward. */
export function objectivesFor(card: string, objectives: readonly ObjectiveDefinition[]): ObjectiveDefinition[] {
  const c = cardFromId(card)!;
  return objectives.filter((o) => {
    const r = o.requirement;
    if (r.type === 'variants_scored_in_run') return true;
    if (r.type === 'hand_cards' || r.type === 'cards_scored_in_run') return (!r.suits || r.suits.includes(c.suit)) && (!r.ranks || r.ranks.includes(c.rank));
    return false;
  });
}

export function cardInsights(data: GameData, card: string, variant: string, objectives: readonly ObjectiveDefinition[]): CardInsights {
  return {
    examples: scoreExamples(data, card, variant),
    upgrades: upgradeSynergies(data, card, variant),
    objectives: objectivesFor(card, objectives),
    tip: TIPS[variant] ?? null,
  };
}

/** How often a pack card is this variant (0–1). */
export function variantOdds(data: GameData, pack: PackDefinition, variant: string): number {
  const v = getVariant(data, variant);
  const pool = data.variants.filter((x) => !pack.variants || pack.variants.includes(x.id));
  if (!pool.includes(v)) return 0;
  const weights = Object.entries(pack.rarityWeights).filter(([r, w]) => w > 0 && pool.some((x) => x.rarity === r));
  const total = weights.reduce((n, [, w]) => n + w, 0);
  const sameRarity = pool.filter((x) => x.rarity === v.rarity).length;
  return total ? (pack.rarityWeights[v.rarity] / total) * (1 / sameRarity) : 0;
}
