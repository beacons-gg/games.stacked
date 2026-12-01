/**
 * Balance simulator: plays thousands of runs with a simple heuristic bot and
 * reports how far runs get. Use it when changing src/game/data.
 *
 *   npm run sim                 # default data
 *   npm run sim -- --runs 5000 --hand 5 --targets 300,750,1500,3000,6000
 *   npm run sim -- --compare-variants 1     # standard deck vs 5 variant slots, per variant
 *   npm run sim -- --deck random5           # every run brings 5 random variants
 *
 * The bot is a reasonable casual player, not an optimal one: it plays the
 * best-scoring selection when that is enough, discards towards flushes or
 * keeps its best combination otherwise, and picks upgrades at random.
 */
import { DEFAULT_GAME_DATA } from '../src/game/data';
import type { DeckVariants, GameData, PlayingCard, RunState } from '../src/game/types';
import { chooseUpgrade, createRun, discardCards, playHand, previewHand } from '../src/game/engine/run';
import { createDeck } from '../src/game/engine/cards';
import { Rng } from '../src/game/engine/random';

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i].replace(/^--/, ''), process.argv[i + 1]);

const runs = Number(args.get('runs') ?? 3000);
const data: GameData = {
  ...DEFAULT_GAME_DATA,
  rules: {
    ...DEFAULT_GAME_DATA.rules,
    ...(args.has('hand') ? { handSize: Number(args.get('hand')) } : {}),
    ...(args.has('plays') ? { playsPerRound: Number(args.get('plays')) } : {}),
    ...(args.has('discards') ? { discardsPerRound: Number(args.get('discards')) } : {}),
    ...(args.has('targets') ? { roundTargets: args.get('targets')!.split(',').map(Number) } : {}),
  },
};
const upgradePolicy = args.get('upgrades') ?? 'random'; // random | rarest | none
const RARITY_RANK = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 } as const;

function subsets<T>(items: T[], max: number): T[][] {
  const out: T[][] = [];
  const rec = (start: number, acc: T[]) => {
    if (acc.length) out.push(acc.slice());
    if (acc.length === max) return;
    for (let i = start; i < items.length; i++) {
      acc.push(items[i]);
      rec(i + 1, acc);
      acc.pop();
    }
  };
  rec(0, []);
  return out;
}

function bestPlay(run: RunState) {
  let best = { ids: [] as string[], score: -1, scoring: [] as PlayingCard[] };
  for (const set of subsets(run.hand, data.rules.maxCardsPerPlay)) {
    const ids = set.map((c) => c.id);
    const r = previewHand(data, run, ids);
    // Prefer more cards on ties: cycles the deck for free.
    if (r && (r.score > best.score || (r.score === best.score && ids.length > best.ids.length)))
      best = { ids, score: r.score, scoring: r.scoringCards };
  }
  return best;
}

function chooseDiscard(run: RunState, keep: PlayingCard[]): string[] {
  const bySuit = new Map<string, PlayingCard[]>();
  for (const c of run.hand) bySuit.set(c.suit, [...(bySuit.get(c.suit) ?? []), c]);
  const flushDraw = [...bySuit.values()].sort((a, b) => b.length - a.length)[0];
  const keepSet = new Set((flushDraw.length >= 4 ? flushDraw : keep).map((c) => c.id));
  return run.hand
    .filter((c) => !keepSet.has(c.id))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, data.rules.maxCardsPerDiscard)
    .map((c) => c.id);
}

/** Deck slots for the variant experiments: `count` cards (ones this variant may sit on) get variant(s). */
const SLOTS = 5;
function slotDeck(r: Rng, variants: string[], count = SLOTS): DeckVariants {
  const out: DeckVariants = {};
  const cards = r.shuffle(createDeck());
  for (const id of variants.length === 1 ? Array(count).fill(variants[0]) : variants) {
    const def = data.variants.find((v) => v.id === id)!;
    const card = cards.find((c) => !out[c.id] && (!def.ranks || def.ranks.includes(c.rank)));
    if (card) out[card.id] = id;
  }
  return out;
}
const deckArg = args.get('deck') ?? 'standard'; // standard | random5 | <variant id> (5 of it)
function deckFor(i: number, deck = deckArg): DeckVariants {
  if (deck === 'standard') return {};
  const r = new Rng(1000 + i);
  if (deck === 'random5') return slotDeck(r, Array.from({ length: SLOTS }, () => data.variants[r.int(0, data.variants.length - 1)].id));
  return slotDeck(r, [deck]);
}

function simulate(n: number, deck: string) {
  const rng = new Rng(12345);
  const reached = new Array(data.rules.roundTargets.length + 1).fill(0);
  const bestHands: number[] = [];
  const handTypeCounts: Record<string, number> = {};
  let wins = 0;
  const byUpgrade: Record<string, { runs: number; wins: number }> = {};
  for (let i = 0; i < n; i++) {
    let run = createRun(data, `sim-${i}`, 0, { personalVariants: deckFor(i, deck) });
    while (run.phase === 'playing' || run.phase === 'choosing_upgrade') {
      if (run.phase === 'choosing_upgrade') {
        const offer = run.offer!;
        const rarest = () =>
          offer.reduce((a, b) => {
            const ra = RARITY_RANK[data.upgrades.find((u) => u.id === a)!.rarity];
            const rb = RARITY_RANK[data.upgrades.find((u) => u.id === b)!.rarity];
            return rb > ra ? b : a;
          });
        const pick =
          upgradePolicy === 'none' ? null : upgradePolicy === 'rarest' ? rarest() : offer[rng.int(0, offer.length - 1)];
        run = chooseUpgrade(data, run, pick);
        continue;
      }
      const best = bestPlay(run);
      const needed = run.targetScore - run.roundScore;
      const discard = chooseDiscard(run, best.scoring);
      if (best.score * run.playsRemaining < needed && run.discardsRemaining > 0 && discard.length > 0) {
        run = discardCards(data, run, discard);
      } else {
        const res = playHand(data, run, best.ids, 0);
        handTypeCounts[res.result.handType] = (handTypeCounts[res.result.handType] ?? 0) + 1;
        run = res.run;
      }
    }
    reached[run.roundsCleared]++;
    if (run.phase === 'won') wins++;
    for (const id of run.upgrades) {
      byUpgrade[id] ??= { runs: 0, wins: 0 };
      byUpgrade[id].runs++;
      if (run.phase === 'won') byUpgrade[id].wins++;
    }
    bestHands.push(run.stats.bestHand?.score ?? 0);
  }
  bestHands.sort((a, b) => a - b);
  return { reached, bestHands, handTypeCounts, wins, byUpgrade };
}

const { reached, bestHands, handTypeCounts, wins, byUpgrade } = simulate(runs, deckArg);

const pct = (n: number) => `${((100 * n) / runs).toFixed(1)}%`;
console.log(`STACKED balance sim: ${runs} runs, hand ${data.rules.handSize}, ${data.rules.playsPerRound} plays / ${data.rules.discardsPerRound} discards, upgrades: ${upgradePolicy}, deck: ${deckArg}`);
console.log(`targets: ${data.rules.roundTargets.join(', ')}`);
let alive = runs;
for (let r = 1; r <= data.rules.roundTargets.length; r++) {
  const cleared = alive - reached[r - 1];
  console.log(`  round ${r}: cleared by ${pct(cleared)} of all runs (${((100 * cleared) / Math.max(1, alive)).toFixed(1)}% of runs that reached it)`);
  alive = cleared;
}
console.log(`win rate: ${pct(wins)}`);
console.log(`best single hand: median ${bestHands[Math.floor(runs / 2)]}, p90 ${bestHands[Math.floor(runs * 0.9)]}`);
const totalHands = Object.values(handTypeCounts).reduce((a, b) => a + b, 0);
console.log('hands played:', Object.entries(handTypeCounts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((100 * v) / totalHands).toFixed(0)}%`).join(', '));
if (upgradePolicy !== 'none') {
  console.log('win rate when owned (only meaningful relative to each other):');
  for (const [id, v] of Object.entries(byUpgrade).sort((a, b) => b[1].wins / b[1].runs - a[1].wins / a[1].runs))
    console.log(`  ${id.padEnd(12)} ${((100 * v.wins) / v.runs).toFixed(1)}%  (${v.runs} runs)`);
}

// Variants: is a full set of 5 slots a strategy, or just a power curve? Same seeds per row.
if (args.has('compare-variants')) {
  const n = Math.min(runs, 1500);
  const base = simulate(n, 'standard');
  const row = (name: string, r: ReturnType<typeof simulate>) =>
    `  ${name.padEnd(10)} win ${((100 * r.wins) / n).toFixed(1).padStart(5)}%  (${(((r.wins - base.wins) * 100) / n >= 0 ? '+' : '') + (((r.wins - base.wins) * 100) / n).toFixed(1)} pts)  best hand median ${r.bestHands[Math.floor(n / 2)]}`;
  console.log(`\nvariant decks (${SLOTS} slots, ${n} runs each, vs the standard deck):`);
  console.log(row('standard', base));
  for (const v of [...data.variants.map((x) => x.id), 'random5']) console.log(row(v, simulate(n, v)));
}
