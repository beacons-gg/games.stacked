import { decodeAppDataJson, encodeAppDataJson } from '@beaconsgg/identity';
import type { AppDataCodec } from '@beaconsgg/client-sdk';
import type { ObjectiveProgress } from '@/progress/objectives';
import type { BlockChange } from '@/storage/blocked';
import type { HeldCards, OwnedCard } from '@/storage/collection';
import type { SavedDeck } from '@/storage/deck';
import type { RaidPasses } from '@/storage/raids';
import type { Profile } from '@/storage/saves';
import type { Share } from '@/storage/shares';

/**
 * The player's card backup: one private Beacon save (app data), encrypted on
 * the device. It holds what lives only on the phone and that the player would
 * miss on a new one. World cards aren't in it: they come back from their rooms
 * (syncCollection), which never close.
 *
 * Every part merges with the same part of another device's save so that the
 * order never matters (src/backup/merge.ts). Anything that can be removed
 * carries a time, so a union never brings it back.
 */
export interface SaveV1 {
  v: 1;
  /** Device and stack cards held (a stack card keeps its signed item), and when copies left (dropped in a stack). */
  held: HeldCards;
  /** Every copy ever held, by card and variant: the frames. */
  ledger: Record<string, string[]>;
  /** Caches a card was claimed from, so their cards can be read back. */
  cacheRooms: string[];
  /** The Arcade deck, as last changed on any device. */
  deck: SavedDeck | null;
  /** Cards dropped in stacks, by item: what a Dealer copy depends on. */
  shares: Record<string, Share>;
  firstDropGift: boolean;
  achievements: Record<string, Achievement>;
  arcade: Profile;
  /** Raid passes and the wins toward the next, as last changed on any device. */
  raids: RaidPasses | null;
  streetBest: number;
  /** Players blocked or unblocked, with when. */
  blocked: Record<string, BlockChange>;
  /** The version of the terms of use agreed to. */
  terms: number;
}

/** Everything in a save but its version. */
export type SaveParts = Omit<SaveV1, 'v'>;

/** What a save keeps of an achievement (not the per-run scratch). */
export type Achievement = Pick<ObjectiveProgress, 'count' | 'done' | 'doneAt' | 'claimed'>;

export const SAVE_NAME = 'main';

export const EMPTY_SAVE: SaveV1 = {
  v: 1,
  held: { cards: {}, gone: {} },
  ledger: {},
  cacheRooms: [],
  deck: null,
  shares: {},
  firstDropGift: false,
  achievements: {},
  arcade: { bestScore: 0, bestRound: 0, runs: 0, wins: 0, bestHand: null, seenUpgrades: [], pickedUpgrades: [] },
  raids: null,
  streetBest: 0,
  blocked: {},
  terms: 0,
};

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCount = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
const isStrings = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');
/** Keys that would reach an object's prototype when merged. */
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const values = <T>(x: unknown, check: (v: unknown) => v is T) => isObject(x) && Object.keys(x).every((k) => !UNSAFE_KEYS.has(k)) && Object.values(x).every(check);

const isCard = (c: unknown): c is OwnedCard =>
  isObject(c) &&
  (c.origin === 'device' || c.origin === 'stack') &&
  ['unique', 'suit', 'variant', 'room', 'source', 'minter'].every((k) => typeof c[k] === 'string') &&
  Number.isInteger(c.rank) &&
  isCount(c.acquiredAt) &&
  (c.origin === 'device' || isObject(c.item));
const isShare = (s: unknown): s is Share =>
  isObject(s) && typeof s.item === 'string' && typeof s.stackId === 'string' && isCount(s.droppedAt) && (s.status === 'waiting' || s.status === 'won' || s.status === 'back');
const isAchievement = (a: unknown): a is Achievement => isObject(a) && isCount(a.count) && typeof a.done === 'boolean' && typeof a.claimed === 'boolean';
const isBlock = (b: unknown): b is BlockChange => isObject(b) && typeof b.blocked === 'boolean' && isCount(b.at);
const isProfile = (p: unknown): p is Profile =>
  isObject(p) && isCount(p.bestScore) && isCount(p.bestRound) && isCount(p.runs) && isCount(p.wins) && isStrings(p.seenUpgrades) && isStrings(p.pickedUpgrades) && (p.bestHand === null || isObject(p.bestHand));

/** Whether every part is there. A save can come from a broken release or from a thief. */
export function isSave(x: unknown): x is SaveV1 {
  if (!isObject(x) || x.v !== 1) return false;
  const { deck, raids } = x;
  return (
    isObject(x.held) &&
    values(x.held.cards, isCard) &&
    values(x.held.gone, isCount) &&
    values(x.ledger, isStrings) &&
    isStrings(x.cacheRooms) &&
    (deck === null || (isObject(deck) && isCount(deck.at) && isObject(deck.variants) && isObject(deck.backs))) &&
    values(x.shares, isShare) &&
    typeof x.firstDropGift === 'boolean' &&
    values(x.achievements, isAchievement) &&
    isProfile(x.arcade) &&
    (raids === null || (isObject(raids) && isCount(raids.at) && isCount(raids.wins) && isCount(raids.passes))) &&
    isCount(x.streetBest) &&
    values(x.blocked, isBlock) &&
    isCount(x.terms)
  );
}

/** A save from a newer STACKED: this build must not read it, or write over it. */
export class NewerSaveError extends Error {
  constructor() {
    super('A newer version of STACKED wrote your backup. Update STACKED to load it.');
  }
}

/**
 * How a save becomes bytes: canonical JSON (the SDK compresses and encrypts
 * it). Every save from a server is checked whole here, and an error stops the
 * sync before anything is written.
 */
export const saveCodec: AppDataCodec<SaveV1> = {
  encode: encodeAppDataJson,
  decode(bytes) {
    const data = decodeAppDataJson(bytes);
    if (isObject(data) && typeof data.v === 'number' && data.v > 1) throw new NewerSaveError();
    if (!isSave(data)) throw new Error('Not a STACKED backup.');
    return data;
  },
};
