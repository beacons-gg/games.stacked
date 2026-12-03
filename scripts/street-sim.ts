/**
 * Street Deal simulator: walks thousands of days on random streets and reports
 * the day scores, to tune the reward tiers (STREET_TIERS in src/world/street).
 *
 *   npx tsx scripts/street-sim.ts                  # 2000 days, 5 blocks walked before each play
 *   npx tsx scripts/street-sim.ts --days 500 --blocks 3,5,8
 *
 * The walker is a sensible casual player: it walks from block to neighbouring
 * block without going back, takes every special card it has room for, keeps a
 * card when it brings a better combination into reach (letting go of one its
 * best hand doesn't use), and plays its best hand after every few blocks.
 */
import { neighbors } from '@beaconsgg/geo';
import { DEFAULT_GAME_DATA as data } from '../src/game/data';
import { Rng, seedToState } from '../src/game/engine/random';
import { playHand } from '../src/game/engine/run';
import type { PlayingCard, RunState } from '../src/game/types';
import { bestPlay, newStreetSession, streetBlock, streetCell, streetDay, streetTier, takeBlock, STREET_TIERS, wouldMake, pickupProblem, type StreetSession } from '../src/world/street';

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i].replace(/^--/, ''), process.argv[i + 1]);
const days = Number(args.get('days') ?? 2000);
const blockCounts = (args.get('blocks') ?? '3,5,8').split(',').map(Number);

/** A card the best five don't use, the lowest first: the one to let go. */
function spare(run: RunState): PlayingCard {
  const best = bestPlay(data, run);
  const unused = run.hand.filter((c) => !best?.cards.includes(c));
  return [...(unused.length ? unused : run.hand)].sort((a, b) => a.rank - b.rank)[0];
}

function walkDay(day: number, blocksPerPlay: number): number {
  const rng = new Rng(seedToState(`sim:${day}`));
  // Noon on a day of 2026, so every pickup falls on the day being walked.
  const now = new Date(2026, day % 12, 1 + (day % 28), 12).getTime();
  const date = streetDay(now);
  let cell = streetCell({ lat: 47.6 + rng.next() * 0.05, lng: -122.35 + rng.next() * 0.05 });
  const seen = new Set([cell]);
  let s: StreetSession = newStreetSession(data, date, `walker${day}`, now);
  while (s.run.phase === 'playing') {
    for (let b = 0; b < blocksPerPlay; b++) {
      const options = neighbors(cell).filter((n) => !seen.has(n));
      cell = options.length ? options[rng.int(0, options.length - 1)] : neighbors(cell)[0];
      seen.add(cell);
      const block = streetBlock(data, date, cell);
      // Standing on the block's centre, walking pace.
      const fix = { ...block.center, accuracy: 5, speed: 1.4, at: now };
      const problem = pickupProblem(data, s, block, fix, now);
      if (!problem) s = takeBlock(data, s, block, fix, now);
      else if (problem === 'full' && block.find.kind === 'card' && wouldMake(data, s.run, block.find.card)) s = takeBlock(data, s, block, fix, now, spare(s.run).id);
    }
    const best = bestPlay(data, s.run);
    if (!best) continue;
    s = { ...s, run: playHand(data, s.run, best.cards.map((c) => c.id), now).run };
  }
  return s.run.totalScore;
}

const pct = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
for (const blocks of blockCounts) {
  const scores = Array.from({ length: days }, (_, d) => walkDay(d, blocks)).sort((a, b) => a - b);
  const tiers = STREET_TIERS.map((t) => `${t.rarity} ${((scores.filter((s) => streetTier(s).tier === t).length / days) * 100).toFixed(0)}%`);
  console.log(
    `${blocks} blocks per play (${blocks * 3} a day): median ${pct(scores, 0.5)}, p25 ${pct(scores, 0.25)}, p75 ${pct(scores, 0.75)}, p90 ${pct(scores, 0.9)}, p99 ${pct(scores, 0.99)} · ${tiers.join(' · ')}`,
  );
}
