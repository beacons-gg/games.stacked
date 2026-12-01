/**
 * Card stacks (doc/card-stacks.md): players drop spare cards on the map, and
 * anyone near a stack wins one by playing a short run. A stack is a Beacon room
 * anyone can add to and take from; it holds up to STACK_CAPACITY cards and
 * closes when the last one is taken. Pure: no network, no storage.
 */
import { decode, encode } from '@beaconsgg/geo';
import { DEFAULT_BACK, normalizeBack } from '@/cosmetics/catalog';
import { verifyItemProvenance } from '@beaconsgg/identity';
import { parseDuration, unsupportedPolicyFeatures, type Policy, type Room } from '@beaconsgg/protocol-types';
import { cardFromId, cardId, DEFAULT_GAME_DATA, type RunChallenge } from '@/game';
import { parseCardItem } from '../challenges/progress';
import { WORLD_CONFIG } from '../config';
import { CLAIM_RADIUS_M } from '../caches';
import type { CardItemBirth } from '../types';

export const STACK_ROOM_TYPE = 'stack';
/** A full deck's worth. */
export const STACK_CAPACITY = 52;
/** Stacks sit at the center of a geohash-7 cell (about 150 m across), never at the dropper's position. */
export const STACK_CELL_PRECISION = 7;
/** Rounds in the run that wins a card from a stack. */
export const PICKUP_ROUNDS = 2;
/** How close counts as "at the stack": the same as a cache. */
export const PICKUP_RADIUS_M = CLAIM_RADIUS_M;
/** A "playing for these cards" reaction counts for this long. */
export const PLAYING_WINDOW_MS = 15 * 60 * 1000;
export const PLAYING_REACTION = 'playing';

/**
 * A stack's policy. Its reactions expire after the playing window (`ttl`, server 1.2.0), so old
 * ones free their slots and a player's repeat refreshes theirs. A server before 1.2.0 refuses a
 * policy with `ttl`, so given that server's `capabilities` the stack goes without one there. Stacks
 * without `ttl` (and those placed before 2026-11-30) only pile up reactions, and the app leaves out
 * the old ones itself.
 */
export function stackPolicy({ playingSec = PLAYING_WINDOW_MS / 1000, capabilities }: { playingSec?: number; capabilities?: readonly string[] } = {}): Policy {
  const policy: Policy = {
    type: STACK_ROOM_TYPE,
    ops: { add: { role: 'public' }, take: { role: 'public' }, list: { role: 'public' }, react: { role: 'public', ttl: `${playingSec}s` } },
    accept: { class: ['card'], capacity: STACK_CAPACITY },
    onEmpty: 'close',
  };
  if (capabilities && unsupportedPolicyFeatures(capabilities, policy).includes('ops.ttl')) policy.ops.react = { role: 'public' };
  return policy;
}

export function stackCell(point: { lat: number; lng: number }): string {
  return encode(point, STACK_CELL_PRECISION);
}

/** Where a stack for this cell goes: the cell's center. */
export function stackLocation(cell: string): { lat: number; lng: number } {
  const c = decode(cell);
  return { lat: c.lat, lng: c.lng };
}

/** What a card is, as signed into a stack item. `src` says where it was first found ('pack', 'objective', 'stack'). */
export interface StackCardBirth extends CardItemBirth {
  src?: string;
}

export function cardBirth(card: { rank: CardItemBirth['rank']; suit: CardItemBirth['suit']; variant: string; back?: string }, src: string): StackCardBirth {
  // Classic is the default, so it's left out (cards from before backs read the same).
  const back = normalizeBack(card.back);
  return { kind: 'card', rank: card.rank, suit: card.suit, variant: card.variant, ...(back !== DEFAULT_BACK ? { back } : {}), src };
}

export interface RawStackItem {
  unique: string;
  birth: Record<string, unknown>;
  mintedBy?: { id: string; sig: string };
  match?: { class?: string };
}

export interface StackCard {
  unique: string;
  card: CardItemBirth;
  /** The account that signed (made) this card. */
  minter: string;
  /** Signed by a STACKED operator (a challenge or cache reward), not a player. */
  official: boolean;
  /** The signed item exactly as it sits in the stack, to keep when it's won. */
  item: Required<Pick<RawStackItem, 'unique' | 'birth' | 'mintedBy'>> & Pick<RawStackItem, 'match'>;
}

export interface StackView {
  id: string;
  name: string;
  location: { lat: number; lng: number };
  cards: StackCard[];
  /** Other players who started a pickup run here recently. */
  playing: number;
  full: boolean;
}

/**
 * A card from someone else, checked before it's shown or kept: signature,
 * our own card schema (a variant this version knows, on a card it fits),
 * and not made by a blocked account.
 */
export function checkStackItem(item: RawStackItem, blocked: readonly string[] = WORLD_CONFIG.blockedMinters): StackCard | null {
  if (!item.mintedBy || !verifyItemProvenance({ unique: item.unique, birth: item.birth }, item.mintedBy)) return null;
  if (blocked.includes(item.mintedBy.id)) return null;
  const card = parseCardItem(item.birth);
  if (!card) return null;
  const variant = DEFAULT_GAME_DATA.variants.find((v) => v.id === card.variant);
  if (variant?.ranks && !variant.ranks.includes(card.rank)) return null;
  if (item.match?.class !== undefined && item.match.class !== 'card') return null;
  return {
    unique: item.unique,
    card,
    minter: item.mintedBy.id,
    official: WORLD_CONFIG.trustedMinters.includes(item.mintedBy.id),
    item: { unique: item.unique, birth: item.birth, mintedBy: item.mintedBy, ...(item.match ? { match: item.match } : {}) },
  };
}

interface Reaction {
  by: string;
  kind: string;
  at: number;
}

/** A stack room as the app shows it. Each card shows once even if a copy was added twice (beacon.server issue). */
export function summarizeStack(
  room: Pick<Room, 'id' | 'location' | 'state'> & { name?: string; policy?: Policy },
  myDid: string | null,
  now = Date.now(),
): StackView {
  const state = (room.state ?? {}) as { contents?: RawStackItem[]; reactions?: Reaction[] };
  // The stack's own reaction ttl; reads still hold expired entries until the next reaction prunes them.
  const ttl = room.policy?.ops.react?.ttl;
  const windowSec = (ttl ? parseDuration(ttl) : undefined) ?? PLAYING_WINDOW_MS / 1000;
  const seen = new Set<string>();
  const cards: StackCard[] = [];
  for (const item of state.contents ?? []) {
    if (seen.has(item.unique)) continue;
    seen.add(item.unique);
    const c = checkStackItem(item);
    if (c) cards.push(c);
  }
  const players = new Set(
    (state.reactions ?? []).filter((r) => r.kind === PLAYING_REACTION && r.by !== myDid && now - r.at * 1000 < windowSec * 1000).map((r) => r.by),
  );
  return {
    id: room.id,
    name: room.name ?? 'Card stack',
    location: { lat: room.location.lat, lng: room.location.lng },
    cards,
    playing: players.size,
    full: (state.contents?.length ?? 0) >= STACK_CAPACITY,
  };
}

/** The pickup run: the same short, seeded run for everyone at this stack. */
export function pickupRun(stackId: string): { seed: string; challenge: RunChallenge } {
  return { seed: `stack:${stackId}`, challenge: { id: `stack:${stackId}`, rounds: PICKUP_ROUNDS } };
}

export const stackIdOfRun = (challengeId: string | undefined) => (challengeId?.startsWith('stack:') ? challengeId.slice('stack:'.length) : null);

export const playingCardOf = (c: CardItemBirth) => cardFromId(cardId(c.rank, c.suit), c.variant)!;
