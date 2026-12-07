import { DEFAULT_GAME_DATA as data } from '@/game';
import { DAILY_PACK, dailyPeriod, drawPack, type PackCard } from '@/collection/packs';
import { addDeviceCards, type OwnedCard } from './collection';
import { readJson, writeJson, writeJsonStrict } from './kv';

/**
 * The daily pack, on this device. Offline and Arcade-only by design: its cards
 * are device cards, never presented as shared-world claims.
 *
 * A new pack is ready 23 hours after the player opens one, not at a fixed
 * time, so each player picks their own pack time (and opening at the same
 * time every day always works). Packs are numbered; the draw is seeded by
 * this install and the pack number, so reopening shows the same cards.
 * Changing the device clock can earn extra packs: that only affects this
 * player's own Arcade, which is an accepted trade for working offline with
 * no account.
 */
const INSTALL_KEY = 'install-id';
const CLAIM_KEY = 'daily-pack';

/** Told when a pack is opened (the next one's time changed). */
const openedListeners = new Set<() => void>();
export function subscribePackOpened(listener: () => void): () => void {
  openedListeners.add(listener);
  return () => {
    openedListeners.delete(listener);
  };
}

/** How long after opening a pack the next one is ready. */
export const PACK_COOLDOWN_MS = 23 * 60 * 60 * 1000;

export async function installId(): Promise<string> {
  const existing = await readJson<string | null>(INSTALL_KEY, null);
  if (existing) return existing;
  const id = Math.floor(Math.random() * 2 ** 48).toString(36);
  await writeJson(INSTALL_KEY, id);
  return id;
}

export interface DailyPack {
  /** The date shown on the pack. */
  period: string;
  /** `unique`: the card's id in the collection once opened. */
  cards: (PackCard & { unique: string })[];
  /** Opened, and the next one isn't ready yet: `cards` are the ones just opened. */
  claimed: boolean;
  /** When the next pack is ready (0: one is ready now). */
  readyAt: number;
}

/** The last pack opened: when, how many packs so far, and the seed it was drawn with. */
interface Claim {
  openedAt: number;
  opened: number;
  seed: string;
}

/** Builds before the 23-hour rule stored `{ period }`: one pack per UTC day. */
async function readClaim(id: string): Promise<Claim | null> {
  const raw = await readJson<Partial<Claim> & { period?: string } | null>(CLAIM_KEY, null);
  if (!raw) return null;
  if (typeof raw.openedAt === 'number' && typeof raw.opened === 'number' && raw.seed) return raw as Claim;
  if (raw.period) return { openedAt: Date.parse(`${raw.period}T00:00:00Z`), opened: 1, seed: `${id}:${raw.period}` };
  return null;
}

/** Pack number `n`'s cards. The install id keeps packs from two devices apart if they're ever merged. */
const packCards = (id: string, n: number, seed: string) => drawPack(data, DAILY_PACK, seed).map((c, i) => ({ ...c, unique: `daily:${id}:${n}:${i}` }));
const seedFor = (id: string, n: number) => `${id}:pack:${n}`;

/** The pack on offer: the next one if it's ready, otherwise the one just opened. */
export async function todaysPack(now = Date.now()): Promise<DailyPack> {
  const id = await installId();
  const claim = await readClaim(id);
  const readyAt = claim ? claim.openedAt + PACK_COOLDOWN_MS : 0;
  if (claim && now < readyAt) {
    return { period: dailyPeriod(claim.openedAt), cards: packCards(id, claim.opened - 1, claim.seed), claimed: true, readyAt };
  }
  const n = claim?.opened ?? 0;
  return { period: dailyPeriod(now), cards: packCards(id, n, seedFor(id, n)), claimed: false, readyAt: 0 };
}

/**
 * Open the pack on offer: add its cards to the collection. Safe to repeat: a
 * second call (a double tap) finds it opened, and the cards have fixed ids per
 * pack, so a crash between the two writes adds nothing new on the retry.
 */
export async function openTodaysPack(now = Date.now()): Promise<DailyPack> {
  const pack = await todaysPack(now);
  if (pack.claimed) return pack;
  const id = await installId();
  const n = (await readClaim(id))?.opened ?? 0;
  const cards: OwnedCard[] = pack.cards.map((c, i) => ({
    unique: c.unique,
    origin: 'device',
    rank: c.playing.rank,
    suit: c.playing.suit,
    variant: c.variant,
    back: c.back,
    room: '',
    source: `${DAILY_PACK.name}, ${pack.period}`,
    minter: '',
    acquiredAt: now + i,
  }));
  await addDeviceCards(cards);
  await writeJsonStrict(CLAIM_KEY, { openedAt: now, opened: n + 1, seed: seedFor(id, n) } satisfies Claim);
  openedListeners.forEach((l) => l());
  return { ...pack, claimed: true, readyAt: now + PACK_COOLDOWN_MS };
}
