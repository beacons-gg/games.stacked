/**
 * Raids (doc/raids.md): a player spends a raid pass to open a 20-minute raid
 * at their map square; up to six players nearby play short raid runs, and
 * every score knocks down the House. Beat the House's target in time and
 * everyone who played gets the same reward card. Pure: no network, no storage.
 *
 * A raid is a Beacon room that only collects scores (`contribute`). The
 * server caps the party (`maxContributors`) and closes scoring after 20
 * minutes; everything else (the target, who beat it, the reward) is worked
 * out the same way on every phone from the room's contents.
 */
import { verifyItemProvenance } from '@beaconsgg/identity';
import type { Policy, Room } from '@beaconsgg/protocol-types';
import { Rng, seedToState, type GameData, type RunChallenge } from '@/game';
import { drawPack, REWARD_PACK, REWARD_RARE_PACK, type PackCard, type PackDefinition } from '@/collection/packs';
import { RAID_BACK } from '@/cosmetics/catalog';

export const RAID_ROOM_TYPE = 'raid';
export const RAID_SCORE_CLASS = 'raid-score';
/** Scoring stays open this long after the raid starts. */
export const RAID_OPEN_SEC = 20 * 60;
/** After that, the room stays readable this long so every phone can see how it ended. */
export const RAID_RESULTS_SEC = 60 * 60;
/** Players per raid (the server refuses a seventh with `full`). */
export const RAID_PARTY_MAX = 6;
/** A typical raid run (one round, every hand, a House rule): the casual bot's median is 500–840 by House rule. */
export const RAID_RUN_SCORE = 650;
/** Passes a player can hold. */
export const RAID_PASS_MAX = 3;
/** Won runs per raid pass. */
export const WINS_PER_PASS = 3;

/**
 * Special cards that can be a raid's House rule: every raider starts with it.
 * Momentum and Mirror are left out: they do nothing in a single round.
 * Frozen: a raid's rule is an index into this list, so changing it would give
 * raiders on different app versions different rules (newer bonus cards such
 * as the suit ones aren't here for that reason).
 */
export const HOUSE_RULES = [
  'lucky_seven',
  'wildfire',
  'greed',
  'recycler',
  'glitch',
  'chaos',
  'royalty',
  'collector',
  'echo',
  'minimalist',
  'double_down',
  'wild_card',
  'overclock',
] as const;

export function raidPolicy(openSec = RAID_OPEN_SEC, resultsSec = RAID_RESULTS_SEC): Policy {
  return {
    type: RAID_ROOM_TYPE,
    ops: { contribute: { role: 'public', phase: 'open' }, list: { role: 'public' }, react: { role: 'public' } },
    lifecycle: { phases: ['open', 'ended'], transitions: { ended: 'endsAt' } },
    derived: { endsAt: { '+': [{ var: 'placedAt' }, openSec] } },
    accept: { class: [RAID_SCORE_CLASS] },
    maxContributors: RAID_PARTY_MAX,
    // Raiders never claim anything, so an ended raid stays readable (for the results) until `claimTtl`
    // has passed, then closes. Without `claimTtl` and `onEmpty`, a room would stay on the server for good.
    onEmpty: 'close',
    claimTtl: `${resultsSec}s`,
  } as Policy;
}

/** A raid's id without its host: what its House rule and reward are drawn from. */
const uniqueOf = (raidId: string) => raidId.split('@')[0];

/** The raid's House rule (a special card every raider starts with), fixed by the raid. */
export function houseRule(raidId: string): string {
  return HOUSE_RULES[new Rng(seedToState(`raid:${uniqueOf(raidId)}:house`)).int(0, HOUSE_RULES.length - 1)];
}

/** What the party must score: about three typical runs alone, and less per player the bigger the party. */
export function raidTarget(players: number): number {
  const n = Math.max(1, players);
  return Math.round((RAID_RUN_SCORE * (3 + 1.5 * (n - 1))) / 50) * 50;
}

/** A raid run: one round, every hand counts, the House rule from the start. Each attempt gets its own deal. */
export function raidRun(raidId: string, attempt: number): { seed: string; challenge: RunChallenge } {
  return {
    seed: `raid:${uniqueOf(raidId)}:${attempt}`,
    challenge: { id: `raid:${raidId}`, rounds: 1, scoreAttack: true, startingUpgrades: [houseRule(raidId)] },
  };
}

export const raidIdOfRun = (challengeId: string | undefined) => (challengeId?.startsWith('raid:') ? challengeId.slice('raid:'.length) : null);

/** A raid run's score, as the item a raider signs and adds to the raid. */
export function raidScoreItem(raidId: string, run: { id: string; score: number }) {
  const score = Math.max(0, Math.floor(run.score));
  return {
    birth: { kind: RAID_SCORE_CLASS, raid: raidId, run: run.id, score },
    match: { class: RAID_SCORE_CLASS, levels: { score } },
  };
}

/** Every raid reward has the San Juan Islands back, found nowhere else. */
const RAID_BACKS = { [RAID_BACK]: 1 };

/** One card, epic or better: a raid beaten by five or six players. */
const RAID_EPIC_PACK: PackDefinition = {
  id: 'raid-epic',
  name: 'Raid reward',
  cards: 1,
  rarityWeights: { common: 0, uncommon: 0, rare: 0, epic: 850, legendary: 150 },
  version: 1,
};

/** The reward pack by party size when the House was beaten: bigger parties draw rarer cards. */
export function raidRewardPack(party: number): PackDefinition {
  const pack = party >= 5 ? RAID_EPIC_PACK : party >= 3 ? REWARD_RARE_PACK : REWARD_PACK;
  // Same pack ids as before, so the card drawn for a raid doesn't change; only the back is the raid's.
  return { ...pack, backWeights: RAID_BACKS };
}

/** The reward for a beaten raid: the same card for everyone in it, drawn from the raid. */
export function raidRewardCard(data: GameData, view: Pick<RaidView, 'id' | 'beaten'>): PackCard | null {
  return view.beaten ? drawPack(data, raidRewardPack(view.beaten.party), `raid:${view.id}`)[0] : null;
}

export interface RaidHit {
  unique: string;
  by: string;
  score: number;
}

export interface RaidView {
  id: string;
  location: { lat: number; lng: number };
  /** Who started it. */
  starter: string;
  houseRule: string;
  /** Epoch ms. */
  startedAt: number;
  endsAt: number;
  /** Still taking scores (when read). */
  open: boolean;
  /** Every score, oldest first (signed by its player; others are left out). */
  hits: RaidHit[];
  /** Players in the order they joined, with their total. */
  party: { did: string; total: number; runs: number }[];
  total: number;
  /** The target for the party as it is now. */
  target: number;
  /** Beaten: the moment the total reached the target for the party at that moment. */
  beaten: { party: number } | null;
  full: boolean;
}

interface RawItem {
  unique?: unknown;
  birth?: { kind?: unknown; raid?: unknown; run?: unknown; score?: unknown };
  mintedBy?: { id: string; sig: string };
}

/** The seconds a derived time adds to the one before it: `{ "+": [{ var }, seconds] }` (raidPolicy). */
function offsetSec(policy: unknown, key: string, fallback: number): number {
  const rule = (policy as { derived?: Record<string, { '+'?: unknown[] }> } | undefined)?.derived?.[key]?.['+'];
  const sec = Array.isArray(rule) ? rule[1] : undefined;
  return typeof sec === 'number' && sec > 0 ? sec : fallback;
}

/**
 * Signature checks already done, by item and signature: a raid is re-read on
 * every hit, and items never change, so each is checked once per session.
 */
const verified = new Map<string, boolean>();
function signedBy(unique: string, birth: Record<string, unknown>, mintedBy: { id: string; sig: string }): boolean {
  const key = `${unique}|${mintedBy.id}|${mintedBy.sig}`;
  let ok = verified.get(key);
  if (ok === undefined) verified.set(key, (ok = verifyItemProvenance({ unique, birth }, mintedBy)));
  return ok;
}

/** Read a raid room. Null if it isn't one (or its times are missing). */
export function summarizeRaid(room: Room, now = Date.now()): RaidView | null {
  if (room.type !== RAID_ROOM_TYPE) return null;
  const state = room.state as { contents?: RawItem[]; placedAt?: number };
  const placedAtSec = typeof state.placedAt === 'number' ? state.placedAt : null;
  if (placedAtSec === null) return null;
  const startedAt = placedAtSec * 1000;
  // The raid's own length, as signed into its policy (the default for a policy that doesn't say).
  const endsAt = startedAt + offsetSec(room.policy, 'endsAt', RAID_OPEN_SEC) * 1000;

  const seen = new Set<string>();
  const hits: RaidHit[] = [];
  for (const item of state.contents ?? []) {
    const unique = typeof item.unique === 'string' ? item.unique : null;
    const score = item.birth?.score;
    if (!unique || seen.has(unique) || item.birth?.kind !== RAID_SCORE_CLASS || typeof score !== 'number' || !Number.isFinite(score) || score < 0) continue;
    // A score signed for another raid (the server takes an item in any room) doesn't count here.
    if (item.birth.raid !== room.id) continue;
    if (!item.mintedBy || !signedBy(unique, item.birth as Record<string, unknown>, item.mintedBy)) continue;
    seen.add(unique);
    hits.push({ unique, by: item.mintedBy.id, score: Math.floor(score) });
  }

  const order: string[] = [];
  const byPlayer = new Map<string, { total: number; runs: number }>();
  let total = 0;
  let beaten: RaidView['beaten'] = null;
  for (const h of hits) {
    if (!byPlayer.has(h.by)) {
      order.push(h.by);
      byPlayer.set(h.by, { total: 0, runs: 0 });
    }
    const p = byPlayer.get(h.by)!;
    p.total += h.score;
    p.runs += 1;
    total += h.score;
    if (!beaten && total >= raidTarget(order.length)) beaten = { party: order.length };
  }

  const starter = (room as { mintedBy?: { id: string } }).mintedBy?.id ?? '';
  return {
    id: room.id,
    location: { lat: room.location.lat, lng: room.location.lng },
    starter,
    houseRule: houseRule(room.id),
    startedAt,
    endsAt,
    open: now < endsAt,
    hits,
    party: order.map((did) => ({ did, ...byPlayer.get(did)! })),
    total,
    target: raidTarget(order.length),
    beaten,
    full: order.length >= RAID_PARTY_MAX,
  };
}

/** Time left in a raid, in words: "19 min" (never "0 min" while it's open). */
export const raidMinutesLeft = (ms: number) => `${Math.max(1, Math.ceil(ms / 60_000))} min`;

/** Is there room for this player? A new player can't join a full party; a member can keep playing. */
export function canJoin(view: RaidView, myDid: string | null): boolean {
  return !view.full || (!!myDid && view.party.some((p) => p.did === myDid));
}
