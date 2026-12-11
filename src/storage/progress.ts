import { dailyPeriod, drawPack, getPack, utcPeriod } from '@/collection/packs';
import { groupCollection, isWorldCard } from '@/collection/deck';
import { DEFAULT_GAME_DATA as data, getVariant } from '@/game';
import { ACHIEVEMENTS, DAILY_COUNT, DAILY_OBJECTIVES } from '@/progress/data';
import { ALL_CHALLENGES, roomId } from '@/world';
import { applyEvent, emptyProgress, pickDaily, type ObjectiveDefinition, type ObjectiveProgress, type ProgressEvent } from '@/progress/objectives';
import { addDeviceCards, loadAllCards, loadContributions, type OwnedCard } from './collection';
import { installId } from './daily';
import { readJson, serialQueue, writeJsonStrict } from './kv';

/**
 * Objective and achievement progress on this device. Every change goes
 * through one queue, so two events close together (a hand, then the run
 * ending) never overwrite each other.
 */
interface State {
  /** `local`: the day is the player's local date (builds before 2026-11-28 used UTC dates). */
  daily: { period: string; ids: string[]; progress: Record<string, ObjectiveProgress>; local?: true } | null;
  achievements: Record<string, ObjectiveProgress>;
}

const KEY = 'objectives';
const ALL = [...DAILY_OBJECTIVES, ...ACHIEVEMENTS];
const def = (id: string) => ALL.find((d) => d.id === id);

const serial = serialQueue();
const readState = () => readJson<State>(KEY, { daily: null, achievements: {} });

/** Load, making sure today's daily objectives are picked. */
async function load(now: number): Promise<State> {
  const state = await readState();
  const period = dailyPeriod(now);
  const d = state.daily;
  if (d && !d.local && d.period === utcPeriod(now)) {
    // Switching from UTC days: keep today's goals and progress until local midnight.
    state.daily = { ...d, period, local: true };
  } else if (!d?.local || d.period !== period) {
    const owned = groupCollection(data, await loadAllCards());
    const player = { variants: new Set(owned.map((e) => e.variant)).size, drop: owned.some((e) => e.droppable.length > 0) };
    // A new seed for local days, so the first local day doesn't repeat the UTC day of the same date.
    const picks = pickDaily(DAILY_OBJECTIVES, `${await installId()}:day:${period}`, DAILY_COUNT, player);
    state.daily = { period, ids: picks.map((x) => x.id), progress: {}, local: true };
  }
  return state;
}

export interface BoardEntry {
  def: ObjectiveDefinition;
  progress: ObjectiveProgress;
}

export interface Board {
  period: string;
  daily: BoardEntry[];
  achievements: BoardEntry[];
}

const board = (s: State): Board => ({
  period: s.daily!.period,
  daily: s.daily!.ids.flatMap((id) => (def(id) ? [{ def: def(id)!, progress: s.daily!.progress[id] ?? emptyProgress() }] : [])),
  achievements: ACHIEVEMENTS.map((d) => ({ def: d, progress: s.achievements[d.id] ?? emptyProgress() })),
});

function apply(s: State, e: ProgressEvent, now: number): ObjectiveDefinition[] {
  const completed: ObjectiveDefinition[] = [];
  const step = (d: ObjectiveDefinition, map: Record<string, ObjectiveProgress>) => {
    const before = map[d.id] ?? emptyProgress();
    const after = applyEvent(d, before, e, now);
    if (after !== before) map[d.id] = after;
    if (after.done && !before.done) completed.push(d);
  };
  for (const id of s.daily!.ids) if (def(id)) step(def(id)!, s.daily!.progress);
  for (const d of ACHIEVEMENTS) step(d, s.achievements);
  return completed;
}

/** Achievements as stored, for the backup. */
export async function loadAchievements(): Promise<Record<string, ObjectiveProgress>> {
  return (await readState()).achievements;
}

/** Change every achievement in one step (merging a backup in), in the same queue as every change. */
export function replaceAchievements(change: (all: Record<string, ObjectiveProgress>) => Record<string, ObjectiveProgress>): Promise<void> {
  return serial(async () => {
    const s = await readState();
    await writeJsonStrict(KEY, { ...s, achievements: change(s.achievements) });
  });
}

/** Record a game event. Returns the objectives it just completed (for a toast). Never throws into gameplay. */
export function recordProgress(e: ProgressEvent, now = Date.now()): Promise<ObjectiveDefinition[]> {
  return serial(async () => {
    const s = await load(now);
    const completed = apply(s, e, now);
    await writeJsonStrict(KEY, s);
    return completed;
  }).catch(() => []);
}

/** The board, after checking what the player owns and has done in the World. */
export function loadBoard(now = Date.now()): Promise<Board> {
  return serial(async () => {
    const s = await load(now);
    const [cards, contributions] = await Promise.all([loadAllCards(), loadContributions()]);
    const ownedRarities = [...new Set(cards.flatMap((c) => (data.variants.some((v) => v.id === c.variant) ? [getVariant(data, c.variant).rarity] : [])))];
    // World cards from rooms that aren't challenges came from caches.
    const challengeRooms = new Set(ALL_CHALLENGES.map((c) => roomId(c.room)));
    const cachesClaimed = new Set(cards.filter((c) => isWorldCard(c) && c.room && !challengeRooms.has(c.room)).map((c) => c.room)).size;
    apply(s, { type: 'snapshot', ownedRarities, contributed: contributions.some((c) => c.status === 'confirmed'), cachesClaimed }, now);
    await writeJsonStrict(KEY, s);
    return board(s);
  });
}

/**
 * Claim a finished objective's reward: its pack's cards join the collection
 * as device cards. Once only: the cards have fixed ids, and the claim is
 * recorded after they are stored.
 */
export function claimReward(id: string, now = Date.now()): Promise<OwnedCard[]> {
  return serial(async () => {
    const s = await load(now);
    const d = def(id);
    const isDaily = s.daily!.ids.includes(id);
    const map = isDaily ? s.daily!.progress : s.achievements;
    const p = map[id];
    if (!d || !d.rewardPack || !p?.done || p.claimed) return [];
    // Local days get their own reward ids, so they never collide with a UTC day of the same date.
    const scope = isDaily ? `day:${s.daily!.period}` : 'achievement';
    const drawn = drawPack(data, getPack(d.rewardPack), `${await installId()}:reward:${scope}:${id}`);
    const cards: OwnedCard[] = drawn.map((c, i) => ({
      unique: `reward:${scope}:${id}:${i}`,
      origin: 'device',
      rank: c.playing.rank,
      suit: c.playing.suit,
      variant: c.variant,
      back: c.back,
      room: '',
      source: d.name,
      minter: '',
      acquiredAt: now + i,
    }));
    await addDeviceCards(cards);
    map[id] = { ...p, claimed: true };
    await writeJsonStrict(KEY, s);
    return cards;
  });
}
