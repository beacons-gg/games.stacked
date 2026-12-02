import { nextDailyReset } from '@/collection/packs';

/**
 * What STACKED reminds the player of, and when: pure, so it's tested without
 * a phone. Every reminder is local (scheduled on the device, nothing sent to
 * a server) and falls in waking hours.
 */
export interface Reminder {
  /** Scheduling it again under the same id replaces the old one. */
  id: 'pack-ready' | 'new-goals';
  at: number;
  title: string;
  body: string;
  /** The screen a tap opens. */
  url: string;
}

/** No reminders before 08:00 or from 22:00, local time: those wait until 08:00. */
export const WAKE_HOUR = 8;
export const SLEEP_HOUR = 22;
/** The new objectives are announced at this hour, the morning after they reset at local midnight. */
export const GOALS_HOUR = 9;

/** `at`, or the next 08:00 when `at` falls in the night. */
export function wakingTime(at: number): number {
  const d = new Date(at);
  if (d.getHours() >= WAKE_HOUR && d.getHours() < SLEEP_HOUR) return at;
  if (d.getHours() >= SLEEP_HOUR) d.setDate(d.getDate() + 1);
  d.setHours(WAKE_HOUR, 0, 0, 0);
  return d.getTime();
}

/** 09:00 on the morning after the objectives next reset (nextDailyReset, the one source of that time). */
export function nextGoalsTime(now: number): number {
  return new Date(nextDailyReset(now)).setHours(GOALS_HOUR, 0, 0, 0);
}

/**
 * The reminders to have scheduled now. Each launch or return to the app
 * plans them again, so a player who stops opening STACKED gets one more of
 * each, not one a day.
 */
export function planReminders({ now, packReadyAt }: { now: number; packReadyAt: number }): Reminder[] {
  const out: Reminder[] = [];
  if (packReadyAt > now) {
    out.push({ id: 'pack-ready', at: wakingTime(packReadyAt), title: 'Your daily pack is ready', body: 'Three free card variants are waiting.', url: '/pack' });
  }
  out.push({ id: 'new-goals', at: nextGoalsTime(now), title: 'New objectives', body: 'Today’s objectives are up. Each one pays out a card variant.', url: '/objectives' });
  return out;
}

/** The note for cards another player won from the player's drops (their Dealer copies just arrived). */
export function wonNote(names: readonly string[]): { title: string; body: string; url: string } {
  return names.length === 1
    ? { title: 'A card you dropped was won', body: `Someone won your ${names[0]}. Its Dealer-back copy is in your collection.`, url: '/shared' }
    : { title: `${names.length} cards you dropped were won`, body: 'Their Dealer-back copies are in your collection.', url: '/shared' };
}
