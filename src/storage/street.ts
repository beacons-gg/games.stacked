import { STREET_BACK } from '@/cosmetics/catalog';
import { DEFAULT_GAME_DATA as data, withKnownVariants } from '@/game';
import { currentSession, newStreetSession, streetDay, streetRewards, type StreetSession } from '@/world/street';
import { addDeviceCards, loadDeviceCards, type OwnedCard } from './collection';
import { installId } from './daily';
import { readJson, serialQueue, writeJson, writeJsonStrict } from './kv';

/**
 * Street Deal on this phone (doc/street-deal.md): the day (src/world/street),
 * in one record written whole, so a card never lands in the hand without its
 * block being marked; and the best day's score.
 */
const KEY = 'street-day';
const BEST_KEY = 'street-best';
/** The day the player said they're not driving: the speed check is off for the rest of it. */
const NOT_DRIVING_KEY = 'street-not-driving';
const writes = serialQueue();

/** The saved day, with any card of a retired variant (Glass) in its hand made plain. */
async function readSession(): Promise<StreetSession | null> {
  const saved = await readJson<StreetSession | null>(KEY, null);
  return saved && { ...saved, run: withKnownVariants(data, saved.run) };
}

/** The day to show (see currentSession), starting today's when there's none: the first look of the day. */
export function loadStreet(now = Date.now()): Promise<StreetSession> {
  return writes(async () => {
    const saved = currentSession(await readSession(), now);
    if (saved) return saved;
    const fresh = newStreetSession(data, streetDay(now), await installId(), now);
    await writeJson(KEY, fresh);
    return fresh;
  });
}

/** The day to show without starting one, for Home: null when a new deal is waiting. */
export async function peekStreet(now = Date.now()): Promise<StreetSession | null> {
  return currentSession(await readSession(), now);
}

/** Whether the player said today that they're not driving (a passenger, on a bike). */
export async function notDrivingToday(now = Date.now()): Promise<boolean> {
  return (await readJson<string | null>(NOT_DRIVING_KEY, null)) === streetDay(now);
}

export function setNotDrivingToday(now = Date.now()): Promise<void> {
  return writeJson(NOT_DRIVING_KEY, streetDay(now));
}

/** The best day's score. */
export const loadStreetBest = (): Promise<number> => readJson<number>(BEST_KEY, 0);

/** Change the best day's score (merging a backup in), in the same queue as keeping a day's card. */
export function replaceStreetBest(change: (best: number) => number): Promise<void> {
  return writes(async () => writeJson(BEST_KEY, change(await loadStreetBest())));
}

export function saveStreet(session: StreetSession): Promise<void> {
  return writes(() => writeJsonStrict(KEY, session));
}

/**
 * Keep one card of the day's best hand: into the collection, then the day is
 * marked kept. The collection holds one card per day, so it decides: if an
 * earlier try got the card in but couldn't mark the day, that card is the one
 * kept, whatever was picked this time. Returns whether the day was the best yet.
 */
export function keepStreetCard(session: StreetSession, cardId: string, now = Date.now()): Promise<{ session: StreetSession; card: OwnedCard; newBest: boolean }> {
  return writes(async () => {
    if (session.kept) throw new Error('This day’s card was already kept');
    const rewards = streetRewards(data, session.run, session.day, session.who);
    const reward = rewards.find((r) => r.card.id === cardId);
    if (!reward) throw new Error(`${cardId} isn't in the day's best hand`);
    const unique = `street:${session.day}`;
    const [device, best] = await Promise.all([loadDeviceCards(), loadStreetBest()]);
    const already = device.find((c) => c.unique === unique);
    const card: OwnedCard = already ?? {
      unique,
      origin: 'device',
      rank: reward.card.rank,
      suit: reward.card.suit,
      variant: reward.card.variant,
      back: STREET_BACK,
      room: '',
      source: 'Street Deal',
      minter: '',
      acquiredAt: now,
    };
    if (!already) await addDeviceCards([card]);
    const kept = { ...session, kept: rewards.find((r) => r.card.rank === card.rank && r.card.suit === card.suit)?.card.id ?? cardId };
    await writeJsonStrict(KEY, kept);
    const newBest = !already && session.run.totalScore > best;
    if (newBest) await writeJson(BEST_KEY, session.run.totalScore);
    return { session: kept, card, newBest };
  });
}
