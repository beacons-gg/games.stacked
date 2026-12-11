import { canonicalJson } from '@beaconsgg/protocol-types';
import type { HeldCards } from '@/storage/collection';
import type { Share } from '@/storage/shares';
import type { Achievement, SaveParts, SaveV1 } from './save';

/**
 * How each part of two devices' saves merges into one that holds what both
 * did. No rule depends on the order: merging is commutative, associative and
 * idempotent (tests/backup-merge.test.ts), so any two devices that have seen
 * the same saves hold the same data. Nothing a player removed comes back: a
 * card dropped is in `held.gone`, and anything else that changes carries a time.
 * Counts take the higher device's: never counted twice, though play split
 * across two phones isn't added up.
 */
export const mergeParts: { [K in keyof SaveParts]: (a: SaveParts[K], b: SaveParts[K]) => SaveParts[K] } = {
  held: mergeHeld,
  ledger: (a, b) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, union(a[k] ?? [], b[k] ?? [])])),
  cacheRooms: union,
  deck: (a, b) => latestOrNull(a, b, (d) => d.at),
  shares: (a, b) => byKey(a, b, mergeShare),
  firstDropGift: (a, b) => a || b,
  achievements: (a, b) => byKey(a, b, mergeAchievement),
  arcade: (a, b) => ({
    bestScore: Math.max(a.bestScore, b.bestScore),
    bestRound: Math.max(a.bestRound, b.bestRound),
    runs: Math.max(a.runs, b.runs),
    wins: Math.max(a.wins, b.wins),
    bestHand: latestOrNull(a.bestHand, b.bestHand, (h) => h.score),
    seenUpgrades: union(a.seenUpgrades, b.seenUpgrades),
    pickedUpgrades: union(a.pickedUpgrades, b.pickedUpgrades),
  }),
  raids: (a, b) => latestOrNull(a, b, (p) => p.at),
  streetBest: Math.max,
  blocked: (a, b) => byKey(a, b, (x, y) => latest(x, y, (c) => c.at)),
  terms: Math.max,
};

/** Equal data: the same canonical JSON, as the save is encoded. */
export const same = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b);

/** Two saves merged part by part. Merged with an empty save, a save comes back in its fixed form (lists sorted). */
export function mergeSaves(a: SaveV1, b: SaveV1): SaveV1 {
  const parts = Object.fromEntries(Object.entries(mergeParts).map(([k, merge]) => [k, (merge as (x: unknown, y: unknown) => unknown)(a[k as keyof SaveParts], b[k as keyof SaveParts])]));
  return { v: 1, ...(parts as SaveParts) };
}

/** A card is held only when acquired after its last copy left: a card won back counts again. */
function mergeHeld(a: HeldCards, b: HeldCards): HeldCards {
  const gone = byKey(a.gone, b.gone, Math.max);
  const cards = byKey(a.cards, b.cards, (x, y) => latest(x, y, (c) => c.acquiredAt));
  return { cards: Object.fromEntries(Object.entries(cards).filter(([u, c]) => !(u in gone) || c.acquiredAt > gone[u])), gone };
}

/** Sorted, so equal data gives equal bytes (the sync compares them). */
function union(a: readonly string[], b: readonly string[]): string[] {
  return [...new Set([...a, ...b])].sort();
}

/** Every key of either side; a key on both sides merged with `merge`. */
function byKey<T>(a: Record<string, T>, b: Record<string, T>, merge: (x: T, y: T) => T): Record<string, T> {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = k in out ? merge(out[k], v) : v;
  return out;
}

/** The one with the higher `rank`; on a tie, the same one whichever side it's on. */
function latest<T>(a: T, b: T, rank: (x: T) => number): T {
  if (a === b) return a;
  const d = rank(a) - rank(b);
  if (d !== 0) return d > 0 ? a : b;
  return canonicalJson(a) >= canonicalJson(b) ? a : b;
}

function latestOrNull<T>(a: T | null, b: T | null, rank: (x: T) => number): T | null {
  return a && b ? latest(a, b, rank) : (a ?? b);
}

/** For the same drop: the phone that took the card back knows; another phone can only see it gone and take it as won. */
const STATUS_RANK: Record<Share['status'], number> = { waiting: 0, won: 1, back: 2 };

/**
 * The latest drop of a card decides where it is now. It was first won at the
 * earliest time any device saw (its Dealer copy was given then), and the win
 * is unseen only when no device that knows of it showed it to the player.
 */
function mergeShare(a: Share, b: Share): Share {
  if (a === b) return a;
  const pick = latest(stripped(a), stripped(b), (s) => s.droppedAt * 4 + STATUS_RANK[s.status]);
  const known = [a, b].filter((s) => s.wonAt !== undefined);
  const seen = known.length ? known.some((s) => s.seen !== false) : a.seen || b.seen || undefined;
  return { ...pick, ...(known.length && { wonAt: Math.min(...known.map((s) => s.wonAt!)) }), ...(seen !== undefined && { seen }) };
}

/** A share without the fields mergeShare works out from both sides. */
function stripped({ wonAt: _w, seen: _s, ...rest }: Share): Share {
  return rest;
}

function mergeAchievement(a: Achievement, b: Achievement): Achievement {
  const done = [a, b].filter((x) => x.done && x.doneAt !== undefined).map((x) => x.doneAt!);
  return {
    count: Math.max(a.count, b.count),
    done: a.done || b.done,
    ...(done.length && { doneAt: Math.min(...done) }),
    claimed: a.claimed || b.claimed,
  };
}
