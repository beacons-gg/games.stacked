/**
 * Shared-world content is data. A record names *where its state lives* (a
 * Beacon host + room) but never how the card game works; the engine only ever
 * sees the game configuration part. Content may come from any compatible
 * Beacon host, including ones run by independent communities.
 */
import type { DeckVariants, Rank, Suit } from '@/game';

/** A room reference: `unique@host`, exactly Beacon's room id format. */
export interface RoomRef {
  /** Host as it appears in room ids, e.g. "localhost:3001" or "beacon.example.org". */
  host: string;
  /** The room's ULID, fixed in data so every client finds the same room. */
  unique: string;
}

export function roomId(ref: RoomRef): string {
  return `${ref.unique}@${ref.host}`;
}

/** A collectible playing-card variant, as minted into a signed item's `birth`. */
export interface CardItemBirth {
  kind: 'card';
  rank: Rank;
  suit: Suit;
  variant: string;
  /** The card's back (a back cosmetic id). Signed in, so it travels with the card. Absent: Classic. */
  back?: string;
}

export interface ChallengeDefinition {
  id: string;
  title: string;
  tagline: string;
  description: string;
  /** Every room needs a real location; this is the challenge's home. */
  home: { name: string; lat: number; lng: number };
  /** Joinable from anywhere (true for the MVP) or only near `home`. */
  requiresPresence: boolean;
  room: RoomRef;
  /** ISO time it opens. Before it, the room is 'upcoming' and contributions get `phase`. Omit to open at placement. */
  startsAt?: string;
  /** ISO time. Contributions are refused (`phase`) after this. */
  endsAt: string;

  /** 1. Game configuration: what everyone plays. Maps onto createRun options. */
  game: {
    seed: string;
    startingUpgrades: string[];
    variants: DeckVariants;
    allowPersonalVariants: boolean;
  };

  /** 2. Contribution rules: what counts. Enforced by the room policy where Beacon can. */
  contribution: {
    /** Each finished challenge run contributes its total score, reported by the player. */
    metric: 'run_total_score';
    /** Not enforceable by policy yet (beacons-gg/beacon.server#4); honest clients respect it. */
    maxRunsPerPlayer: number | null;
    /**
     * Challenge runs a player may start each day (local midnight to midnight); a run is used when
     * it starts. Kept by the app, not the server (beacon.server#4). Omit for no limit.
     */
    runsPerDay?: number;
    /** The lowest score a run needs to count. The room refuses lower ones (`accept.minLevels`). */
    minScore?: number;
  };

  /**
   * 3. Reward claims, by community total, ascending. The first tier is the
   * goal; any later ones are stretch goals. Each contributor can collect one
   * card from each tier the community reaches (server-enforced), while supply lasts.
   */
  rewards: RewardTier[];
}

export interface RewardTier {
  /** The room's reward pool for this tier (a Beacon pool name; never a reserved state key). */
  pool: string;
  /** Community total that unlocks it. */
  goal: number;
  card: CardItemBirth;
  /** Cards seeded into the pool when the room is placed. */
  supply: number;
}
