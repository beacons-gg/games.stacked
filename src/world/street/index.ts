/**
 * Street Deal (doc/street-deal.md): every block on the map holds a card each
 * day, the same for everyone. Players walk to pick cards up, build a hand on
 * top of two private pocket cards, and play it with the special cards they
 * find, three hands a day. The whole deal is worked out on the phone from the
 * block and the date: nothing is sent anywhere, and it works on any street in
 * the world. Pure: no storage, no location, no network.
 */
import { bboxAround, cellBounds, coveringCells, decode, encode, type BBox } from '@beaconsgg/geo';
import { dailyPeriod, drawVariant, nextDailyReset, REWARD_RARE_PACK } from '@/collection/packs';
import {
  cardFromId,
  cardId,
  createDeck,
  createRun,
  drawEntry,
  evaluateHand,
  getVariant,
  RANKS,
  releaseCards,
  resolveEffects,
  Rng,
  RuleError,
  scoreHand,
  seedToState,
  sumRule,
  SUITS,
  upgradeEntries,
  type GameData,
  type HandTypeId,
  type PlayingCard,
  type Rarity,
  type RunState,
  type ScoreChance,
} from '@/game';
import { distanceMeters } from '../geo';

type Point = { lat: number; lng: number };

/** A block is a geohash-7 cell: about 150 m tall, and narrower away from the equator. */
const CELL_PRECISION = 7;
/** You can pick up a block's card inside it, or this close to its edge (GPS wobble, a block you can't walk into). */
export const STREET_REACH_M = 30;
/** Private cards each player starts the day with, like the hole cards in Texas Hold'em. */
export const POCKET_CARDS = 2;
/** Hands a day. The reward tiers are tuned for it. */
export const STREET_PLAYS = 3;
/** About 1 block in 8 holds a special card instead of a playing card. */
export const SPECIAL_CHANCE = 1 / 8;
/** About 1 playing card in 20 lying in the street is a shiny variant, mostly common, like a daily pack's. */
const SHINY_CHANCE = 1 / 20;
const SHINY_WEIGHTS: Record<Rarity, number> = { common: 600, uncommon: 280, rare: 100, epic: 18, legendary: 2 };
/** A fix less certain than this can't pick anything up (a ±200 m fix could be on any block). */
const MAX_ACCURACY_M = 75;
/** Pickups pause above this speed, about 25 km/h: Street Deal is for walking, not driving. */
export const STREET_MAX_SPEED_MPS = 7;
/** Speed is only worked out between fixes at least this far apart in time: closer ones are mostly GPS wobble. */
export const SPEED_WINDOW_MS = 5000;

/** The day a moment falls in: the player's local date. The streets are re-dealt at their midnight. */
export const streetDay = dailyPeriod;
/** When the next deal lands: the player's next local midnight. */
export const nextDeal = nextDailyReset;

// ── The deal ────────────────────────────────────────────────────────────────

/** What lies on a block today: a playing card (shiny when it has a variant) or a special card. */
export type StreetFind = { kind: 'card'; card: PlayingCard } | { kind: 'special'; upgrade: string };

export interface StreetBlock {
  cell: string;
  center: Point;
  bounds: BBox;
  find: StreetFind;
}

/** Special cards that can lie on the street: not those that need rounds to clear (Momentum), since a day has none. */
const onTheStreet = (data: GameData) => data.upgrades.filter((u) => !u.effects.some((e) => e.type === 'mult_per_round_cleared'));

/** Today's find on a block. Same day, same block: same find, on every phone. */
export function streetFind(data: GameData, day: string, cell: string): StreetFind {
  const rng = new Rng(seedToState(`street:${day}:${cell}`));
  if (rng.next() < SPECIAL_CHANCE) {
    // A family (the suit cards) lies on a block as often as one card would.
    const drawn = drawEntry(rng, upgradeEntries(onTheStreet(data)), (entry) => data.rules.rarityWeights[entry[0].rarity])!;
    return { kind: 'special', upgrade: drawn.upgrade.id };
  }
  const rank = RANKS[rng.int(0, RANKS.length - 1)];
  const suit = SUITS[rng.int(0, SUITS.length - 1)];
  const id = cardId(rank, suit);
  return { kind: 'card', card: cardFromId(id, rng.next() < SHINY_CHANCE ? variantFor(data, id, SHINY_WEIGHTS, rng) : undefined)! };
}

/** A variant that can be on this card, by rarity weight (Royal is for J, Q, K only). */
function variantFor(data: GameData, id: string, weights: Record<Rarity, number>, rng: Rng): string {
  const rank = cardFromId(id)!.rank;
  return drawVariant(
    data.variants.filter((v) => !v.ranks || v.ranks.includes(rank)),
    weights,
    rng,
  ).id;
}

export function streetCell(point: Point): string {
  return encode(point, CELL_PRECISION);
}

export function streetBlock(data: GameData, day: string, cell: string): StreetBlock {
  const c = decode(cell);
  return { cell, center: { lat: c.lat, lng: c.lng }, bounds: cellBounds(cell), find: streetFind(data, day, cell) };
}

/** The blocks a map `size` points big shows at `zoom`, centred on `at`: what fits the screen, whatever its shape and the latitude. */
export function blocksInView(data: GameData, day: string, at: Point, size: { width: number; height: number }, zoom: number): StreetBlock[] {
  // MapLibre's world is 512 points wide at zoom 0.
  const meters = (40_075_017 * Math.cos((at.lat * Math.PI) / 180)) / (512 * 2 ** zoom);
  const wide = bboxAround(at, (size.width / 2) * meters);
  const tall = bboxAround(at, (size.height / 2) * meters);
  return coveringCells({ minLng: wide.minLng, maxLng: wide.maxLng, minLat: tall.minLat, maxLat: tall.maxLat }, CELL_PRECISION).map((cell) => streetBlock(data, day, cell));
}

/** A player's two private cards for the day: theirs alone (by device), never the same card twice. */
export function pocketCards(day: string, who: string): PlayingCard[] {
  return new Rng(seedToState(`street:${day}:pocket:${who}`)).shuffle(createDeck()).slice(0, POCKET_CARDS);
}

// ── Where the player is ─────────────────────────────────────────────────────

/** A position fix: `speed` in metres a second, `accuracy` in metres. A stale one (from before the screen was left) reaches nothing. */
export interface StreetFix extends Point {
  accuracy: number | null;
  speed: number | null;
  at: number;
  stale?: true;
}

/** How far a point is from a block: 0 inside it, else to the nearest point of its edge. */
export function metersToBlock(p: Point, b: BBox): number {
  return distanceMeters(p, { lat: Math.min(Math.max(p.lat, b.minLat), b.maxLat), lng: Math.min(Math.max(p.lng, b.minLng), b.maxLng) });
}

/** The blocks a player at this position can pick up from: the one they're on, and any within reach of its edge. Nearest first. */
export function reachableCells(p: Point): string[] {
  return coveringCells(bboxAround(p, STREET_REACH_M), CELL_PRECISION)
    .filter((c) => metersToBlock(p, cellBounds(c)) <= STREET_REACH_M)
    .sort((a, b) => metersToBlock(p, cellBounds(a)) - metersToBlock(p, cellBounds(b)));
}

/** Why a fix can't pick anything up right now, or null when it can. */
export function positionProblem(fix: Pick<StreetFix, 'accuracy' | 'speed'>): 'fuzzy' | 'moving' | null {
  if (fix.accuracy !== null && fix.accuracy > MAX_ACCURACY_M) return 'fuzzy';
  if (fix.speed !== null && fix.speed > STREET_MAX_SPEED_MPS) return 'moving';
  return null;
}

/**
 * Speed between two fixes, for a phone that doesn't report one: what the
 * fixes' accuracy could account for is left out, so standing still with a
 * wobbly fix never reads as driving. Null when they're too close in time to tell.
 */
export function speedBetween(a: Pick<StreetFix, 'lat' | 'lng' | 'accuracy' | 'at'>, b: Pick<StreetFix, 'lat' | 'lng' | 'accuracy' | 'at'>): number | null {
  if (b.at - a.at < SPEED_WINDOW_MS) return null;
  return Math.max(0, distanceMeters(a, b) - (a.accuracy ?? 0) - (b.accuracy ?? 0)) / ((b.at - a.at) / 1000);
}

const POINTS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'] as const;

/** Which way a point lies from another, to eight points of the compass ("northeast"). */
export function compass(from: Point, to: Point): (typeof POINTS)[number] {
  const dLat = to.lat - from.lat;
  const dLng = (to.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180);
  const deg = ((Math.atan2(dLng, dLat) * 180) / Math.PI + 360) % 360;
  return POINTS[Math.round(deg / 45) % 8];
}

// ── The day ─────────────────────────────────────────────────────────────────

/**
 * A player's Street Deal day: a score-attack run with no deck (the hand is
 * whatever was picked up), the blocks taken, and the card kept at the end.
 */
export interface StreetSession {
  day: string;
  /** Whose pocket cards (the install), so the day's draws stay the same. */
  who: string;
  run: RunState;
  /** Blocks picked up this day (geohash-7 cells). */
  taken: string[];
  /** The card id kept from the best hand, once the day is done. */
  kept: string | null;
}

export const streetRunId = (day: string) => `street:${day}`;

/** A new day: the pocket cards in hand, no special cards, the day's plays. */
export function newStreetSession(data: GameData, day: string, who: string, now: number): StreetSession {
  const run = createRun(data, `${streetRunId(day)}:${who}`, now, {
    challenge: { id: streetRunId(day), scoreAttack: true, plays: STREET_PLAYS },
    hand: pocketCards(day, who),
  });
  return { day, who, run, taken: [], kept: null };
}

/** The day is over when its plays are spent, or when it's an earlier day than today. */
export const dayOver = (s: StreetSession, now: number) => s.run.phase !== 'playing' || s.day !== streetDay(now);
/** Over, with hands played and no card kept yet: its card is still to keep, even after midnight. */
export const toKeep = (s: StreetSession, now: number) => dayOver(s, now) && s.kept === null && s.run.stats.handsPlayed > 0;
/** The day to show: today's, or an earlier one whose card is still to keep. Null: a new deal is waiting. */
export const currentSession = (s: StreetSession | null, now: number) => (s && (s.day === streetDay(now) || toKeep(s, now)) ? s : null);

export type PickupProblem = 'over' | 'taken' | 'no_fix' | 'fuzzy' | 'moving' | 'out_of_reach' | 'held' | 'full';

/**
 * Why a block's find can't be picked up now, or null when it can. 'full' means
 * a swap: let a card (or a special card) go for it.
 */
export function pickupProblem(data: GameData, s: StreetSession, block: StreetBlock, fix: StreetFix | null, now: number): PickupProblem | null {
  if (dayOver(s, now)) return 'over';
  if (s.taken.includes(block.cell)) return 'taken';
  if (!fix || fix.stale) return 'no_fix';
  const position = positionProblem(fix);
  if (position) return position;
  if (!reachableCells(fix).includes(block.cell)) return 'out_of_reach';
  return handRoom(data, s.run, block.find);
}

/** The hand already has this card (or this special card): a block holding it has nothing to give. */
export const holds = (run: RunState, find: StreetFind) => (find.kind === 'card' ? run.hand.some((c) => c.id === find.card.id) : run.upgrades.includes(find.upgrade));

/** Whether the find fits the hand as it is. */
function handRoom(data: GameData, run: RunState, find: StreetFind): 'held' | 'full' | null {
  if (holds(run, find)) return 'held';
  if (find.kind === 'card') return run.hand.length >= data.rules.handSize ? 'full' : null;
  return run.upgrades.length >= data.rules.maxUpgrades ? 'full' : null;
}

/**
 * Pick up a block's find, letting `swap` (a card id, or a special card's id)
 * go first when the hand or the special cards are full, and mark the block
 * taken. A card let go is a discard, so Recycler and Double Down count it.
 */
export function takeBlock(data: GameData, s: StreetSession, block: StreetBlock, fix: StreetFix | null, now: number, swap?: string): StreetSession {
  const problem = pickupProblem(data, s, block, fix, now);
  if (problem && !(problem === 'full' && swap)) throw new RuleError(`Can't pick it up: ${problem}`);
  let run = s.run;
  if (swap) run = run.upgrades.includes(swap) ? { ...run, upgrades: run.upgrades.filter((u) => u !== swap) } : releaseCards(run, [swap]);
  if (handRoom(data, run, block.find)) throw new RuleError('No room for it');
  run = block.find.kind === 'card' ? { ...run, hand: [...run.hand, block.find.card] } : { ...run, upgrades: [...run.upgrades, block.find.upgrade] };
  return { ...s, run, taken: [...s.taken, block.cell] };
}

// ── The best hand, and what a block would make ──────────────────────────────

/** Every way to choose `min` to `max` of these cards. */
function* choose(cards: readonly PlayingCard[], min: number, max: number): Generator<PlayingCard[]> {
  for (let mask = 1; mask < 1 << cards.length; mask++) {
    let bits = 0;
    for (let m = mask; m; m &= m - 1) bits++;
    if (bits >= min && bits <= max) yield cards.filter((_, i) => mask & (1 << i));
  }
}

export interface BestPlay {
  cards: PlayingCard[];
  handType: HandTypeId;
  /** Only what's certain: chance effects (Lucky, Glitch, Chaos) aren't counted, as in a breakdown. */
  score: number;
}

/** The best hand the run's cards can play now, with its special cards. Null for an empty hand. */
export function bestPlay(data: GameData, run: RunState): BestPlay | null {
  let best: BestPlay | null = null;
  for (const cards of choose(run.hand, 1, data.rules.maxCardsPerPlay)) {
    const chances: ScoreChance[] = [];
    const r = scoreHand(data, cards, run, chances);
    if (!best || r.score > best.score) best = { cards, handType: r.handType, score: r.score };
  }
  return best;
}

/** Hand types weakest first, for comparing combinations. */
const typeRank = (data: GameData, t: HandTypeId) => Object.keys(data.hands).indexOf(t);
const flushWildcards = (data: GameData, upgrades: readonly string[]) => sumRule(resolveEffects(data, upgrades), 'flush_wildcards');

/** The strongest combination in these cards (any 5 of them), with the run's Wild Card if it has one. Fast: no scoring. */
export function bestHandType(data: GameData, cards: readonly PlayingCard[], upgrades: readonly string[]): HandTypeId | null {
  if (!cards.length) return null;
  const wild = flushWildcards(data, upgrades);
  if (cards.length <= 5) return evaluateHand(cards, { flushWildcards: wild }).handType;
  let best: HandTypeId | null = null;
  for (const five of choose(cards, 5, 5)) {
    const t = evaluateHand(five, { flushWildcards: wild }).handType;
    if (!best || typeRank(data, t) > typeRank(data, best)) best = t;
  }
  return best;
}

/**
 * What picking up a card would make: the better combination it brings into
 * reach, or null when it adds nothing new. A full hand can always let go of a
 * card the best five don't use, so the card is weighed with the whole hand:
 * only the fives that include it are new.
 */
export function wouldMake(data: GameData, run: RunState, card: PlayingCard, now: HandTypeId | null = bestHandType(data, run.hand, run.upgrades)): HandTypeId | null {
  if (run.hand.some((c) => c.id === card.id)) return null;
  const wild = flushWildcards(data, run.upgrades);
  const others = run.hand.length >= 5 ? choose(run.hand, 4, 4) : [run.hand];
  let best: HandTypeId | null = null;
  for (const rest of others) {
    const t = evaluateHand([...rest, card], { flushWildcards: wild }).handType;
    if (!best || typeRank(data, t) > typeRank(data, best)) best = t;
  }
  return best && (!now || typeRank(data, best) > typeRank(data, now)) ? best : null;
}

// ── The day's reward ────────────────────────────────────────────────────────

/**
 * The reward tiers: the day's score sets how rare the kept card's variant is;
 * `rarity` names a tier by the least rare variant it gives. Tuned with
 * scripts/street-sim.ts: a walker who passes 5 blocks before each
 * play (about 25 minutes a day) reaches Uncommon or better on about half its
 * days; one who passes 8 reaches Rare or better on about half, and Epic on 1 in 14.
 */
export const STREET_TIERS: readonly { score: number; rarity: Rarity; weights: Record<Rarity, number> }[] = [
  { score: 0, rarity: 'common', weights: { common: 800, uncommon: 180, rare: 20, epic: 0, legendary: 0 } },
  { score: 400, rarity: 'uncommon', weights: { common: 0, uncommon: 750, rare: 220, epic: 30, legendary: 0 } },
  { score: 1000, rarity: 'rare', weights: REWARD_RARE_PACK.rarityWeights },
  { score: 2500, rarity: 'epic', weights: { common: 0, uncommon: 0, rare: 0, epic: 850, legendary: 150 } },
];
export type StreetTier = (typeof STREET_TIERS)[number];

/** The tier a day's score reached, and the next one to aim for. */
export function streetTier(score: number): { tier: StreetTier; next: StreetTier | null } {
  let i = 0;
  while (STREET_TIERS[i + 1] && score >= STREET_TIERS[i + 1].score) i++;
  return { tier: STREET_TIERS[i], next: STREET_TIERS[i + 1] ?? null };
}

/** A card on offer at the end of a day, as the variant it would be kept as. */
export interface StreetReward {
  card: PlayingCard & { variant: string };
  rarity: Rarity;
}

/**
 * The cards on offer at the end of a day: each card of the best hand, with the
 * variant it would be kept as. A shiny card from the street keeps its own; the
 * others draw one from the day's tier, seeded so reopening shows the same offer.
 * Every kept card has the Street back (STREET_BACK).
 */
export function streetRewards(data: GameData, run: RunState, day: string, who: string): StreetReward[] {
  const best = run.stats.bestHand;
  if (!best) return [];
  const { weights } = streetTier(run.totalScore).tier;
  return best.cards.map((card) => {
    const variant = card.variant ?? variantFor(data, card.id, weights, new Rng(seedToState(`street:${day}:${who}:keep:${card.id}`)));
    return { card: { ...card, variant }, rarity: getVariant(data, variant).rarity };
  });
}
