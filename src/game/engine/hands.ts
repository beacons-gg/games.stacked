import type { HandEvaluation, PlayingCard, Rank } from '../types';

export interface EvaluateOptions {
  /** Cards that may count as any suit for flushes (Wild Card upgrade). */
  flushWildcards?: number;
}

/**
 * Find the best poker combination in the played cards (1–5 cards).
 *
 * Partial-hand rules, applied consistently:
 * - Straights and flushes need exactly five cards.
 * - Rank combinations (pairs, trips, quads, full house) can be played with
 *   just the cards that form them; extra cards are "kickers" that do not score.
 * - High Card scores only the single highest card.
 * - Aces are high, and also low in the A-2-3-4-5 straight.
 */
export function evaluateHand(
  played: readonly PlayingCard[],
  options: EvaluateOptions = {},
): HandEvaluation {
  if (played.length === 0) throw new Error('Cannot evaluate an empty hand');
  if (played.length > 5) throw new Error('A hand has at most five cards');

  const byRank = new Map<Rank, PlayingCard[]>();
  for (const card of played) {
    const group = byRank.get(card.rank) ?? [];
    group.push(card);
    byRank.set(card.rank, group);
  }
  // Largest group first, then highest rank.
  const groups = [...byRank.values()].sort(
    (a, b) => b.length - a.length || b[0].rank - a[0].rank,
  );
  const inPlayOrder = (cards: PlayingCard[]) =>
    played.filter((c) => cards.includes(c));

  const flush = isFlush(played, options.flushWildcards ?? 0);
  const straight = isStraight(played);
  const all = played.slice();

  if (straight && flush) return { handType: 'straight_flush', scoringCards: all };
  if (groups[0].length === 4) return { handType: 'four_of_a_kind', scoringCards: inPlayOrder(groups[0]) };
  if (groups[0].length === 3 && groups[1]?.length === 2) return { handType: 'full_house', scoringCards: all };
  if (flush) return { handType: 'flush', scoringCards: all };
  if (straight) return { handType: 'straight', scoringCards: all };
  if (groups[0].length === 3) return { handType: 'three_of_a_kind', scoringCards: inPlayOrder(groups[0]) };
  if (groups[0].length === 2 && groups[1]?.length === 2)
    return { handType: 'two_pair', scoringCards: inPlayOrder([...groups[0], ...groups[1]]) };
  if (groups[0].length === 2) return { handType: 'pair', scoringCards: inPlayOrder(groups[0]) };

  const highest = played.reduce((best, c) => (c.rank > best.rank ? c : best));
  return { handType: 'high_card', scoringCards: [highest] };
}

function isFlush(cards: readonly PlayingCard[], wildcards: number): boolean {
  if (cards.length !== 5) return false;
  const counts = new Map<string, number>();
  for (const c of cards) counts.set(c.suit, (counts.get(c.suit) ?? 0) + 1);
  const most = Math.max(...counts.values());
  return most + Math.min(wildcards, cards.length - most) >= 5;
}

function isStraight(cards: readonly PlayingCard[]): boolean {
  if (cards.length !== 5) return false;
  const ranks = [...new Set(cards.map((c) => c.rank))].sort((a, b) => a - b);
  if (ranks.length !== 5) return false;
  if (ranks[4] - ranks[0] === 4) return true;
  // Wheel: A-2-3-4-5
  return ranks.join(',') === '2,3,4,5,14';
}

/**
 * The longest run of consecutive ranks among the played cards (ace high or
 * low), used by the Collector upgrade: `length` counts distinct ranks, `cards`
 * is every played card in the run (duplicates included).
 */
export function longestRankRun(played: readonly PlayingCard[]): { length: number; cards: PlayingCard[] } {
  const ranks = new Set<number>(played.map((c) => c.rank));
  if (ranks.has(14)) ranks.add(1);
  const sorted = [...ranks].sort((a, b) => a - b);
  let best: number[] = [];
  let current: number[] = [];
  for (const r of sorted) {
    current = current.length && r === current[current.length - 1] + 1 ? [...current, r] : [r];
    if (current.length > best.length) best = current;
  }
  const inRun = new Set(best.map((r) => (r === 1 ? 14 : r)));
  return { length: best.length, cards: played.filter((c) => inRun.has(c.rank)) };
}
