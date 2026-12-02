import { describe, expect, it } from 'vitest';
import { topContributors } from '../challenges/activity';
import { movedFar, nearbyFeed, SEARCH_AGAIN_M } from '../discover';
import { ulid } from 'ulid';
import type { RoomItem } from '../challenges/progress';

describe('nearbyFeed', () => {
  it('puts raids, stacks and caches in one list, nearest first', () => {
    const feed = nearbyFeed([{ id: 'r', distance: 900 }], [{ id: 's1', distance: 300 }, { id: 's2', distance: 5000 }], [{ id: 'c', distance: 900 }]);
    expect(feed.map((e) => `${e.kind}:${e.item.id}`)).toEqual(['stack:s1', 'raid:r', 'cache:c', 'stack:s2']);
  });
});

describe('movedFar', () => {
  const home = { lat: 52.358, lng: 4.8686 };
  it('searches again only once the map settles a fifth of the search radius away', () => {
    // About 1.5 km: a nudge.
    expect(movedFar(home, { lat: 52.37, lng: 4.88 })).toBe(false);
    // 0.1° of latitude is about 11 km: the next town.
    expect(movedFar(home, { lat: 52.458, lng: 4.8686 })).toBe(true);
    expect(SEARCH_AGAIN_M).toBeGreaterThan(5_000);
  });
});

describe('topContributors', () => {
  const item = (owner: string, score: number, t: number): RoomItem => ({ unique: ulid(t), owner, birth: {}, match: { class: 'run-score', levels: { score } } });
  const state = { contents: [item('a', 100, 1), item('b', 400, 2), item('a', 350, 3), item('me', 50, 4), item('blocked', 999, 5)] };

  it('ranks players by everything they added, one line each', () => {
    expect(topContributors(state, 'me', 5, ['blocked'])).toEqual([
      { did: 'a', mine: false, total: 450, runs: 2 },
      { did: 'b', mine: false, total: 400, runs: 1 },
      { did: 'me', mine: true, total: 50, runs: 1 },
    ]);
    expect(topContributors(state, 'me', 1)).toEqual([{ did: 'blocked', mine: false, total: 999, runs: 1 }]);
  });

  it('never hides the player', () => {
    expect(topContributors(state, 'me', 5, ['me']).some((p) => p.mine)).toBe(true);
  });
});
