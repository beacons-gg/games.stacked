import { cellBounds, decode } from '@beaconsgg/geo';
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_DATA as data, getVariant, playHand, RuleError } from '@/game';
import { cards } from '@/game/engine/__tests__/helpers';
import {
  bestHandType,
  bestPlay,
  blocksInView,
  compass,
  currentSession,
  dayOver,
  newStreetSession,
  pickupProblem,
  pocketCards,
  positionProblem,
  reachableCells,
  SPECIAL_CHANCE,
  speedBetween,
  STREET_PLAYS,
  STREET_REACH_M,
  STREET_TIERS,
  streetBlock,
  streetCell,
  streetFind,
  streetRewards,
  streetRunId,
  streetTier,
  takeBlock,
  toKeep,
  wouldMake,
  type StreetBlock,
  type StreetFind,
  type StreetSession,
} from '../street';

const DAY = '2026-12-03';
/** Noon on DAY, in the test machine's time zone: the day is the player's local date. */
const NOON = new Date(2026, 11, 3, 12).getTime();
const SEATTLE = { lat: 47.6145, lng: -122.3205 };
/** A day with this hand and these special cards. */
const dayWith = (hand: string, upgrades: string[] = []): StreetSession => {
  const s = newStreetSession(data, DAY, 'me', NOON);
  return { ...s, run: { ...s.run, hand: hand ? cards(hand) : [], upgrades } };
};
/** A block (a real cell near Seattle) holding this find, and a fix standing on it. */
const CELL = streetCell(SEATTLE);
const blockOf = (find: StreetFind, cell = CELL): StreetBlock => ({ ...streetBlock(data, DAY, cell), find });
const on = (b: StreetBlock) => ({ ...b.center, accuracy: 8, speed: 1.2, at: NOON });
const card = (code: string): StreetFind => ({ kind: 'card', card: cards(code)[0] });

describe('the deal', () => {
  it('is the same for everyone on a block, and changes with the day', () => {
    expect(streetFind(data, DAY, CELL)).toEqual(streetFind(data, DAY, CELL));
    const blocks = blocksInView(data, DAY, SEATTLE, { width: 400, height: 600 }, 15);
    const tomorrow = blocks.map((b) => streetFind(data, '2026-12-04', b.cell));
    expect(tomorrow.filter((f, i) => JSON.stringify(f) !== JSON.stringify(blocks[i].find)).length).toBeGreaterThan(blocks.length / 2);
  });

  it('puts a special card on about 1 block in 8 and a shiny card on a few, never one that needs rounds', () => {
    const finds = Array.from({ length: 6000 }, (_, i) => streetFind(data, DAY, `c23nb${String(i).padStart(4, '0')}`));
    const specials = finds.filter((f) => f.kind === 'special');
    expect(specials.length / finds.length).toBeGreaterThan(SPECIAL_CHANCE * 0.8);
    expect(specials.length / finds.length).toBeLessThan(SPECIAL_CHANCE * 1.2);
    expect(specials.some((f) => f.kind === 'special' && f.upgrade === 'momentum')).toBe(false);
    // The four suit cards lie on the street together about as often as one other common card.
    const lying = (ids: string[]) => specials.filter((f) => f.kind === 'special' && ids.includes(f.upgrade)).length;
    const suits = lying(data.upgrades.filter((u) => u.family === 'suit').map((u) => u.id));
    expect(suits / lying(['greed'])).toBeGreaterThan(0.6);
    expect(suits / lying(['greed'])).toBeLessThan(1.6);
    const shiny = finds.flatMap((f) => (f.kind === 'card' && f.card.variant ? [f.card] : []));
    expect(shiny.length / finds.length).toBeGreaterThan(0.03);
    expect(shiny.length / finds.length).toBeLessThan(0.07);
    for (const c of shiny) {
      const v = getVariant(data, c.variant!);
      expect(!v.ranks || v.ranks.includes(c.rank)).toBe(true);
    }
  });

  it('covers a phone’s map to its corners at any latitude, at the furthest zoom that draws cards, without too many of them', () => {
    const size = { width: 412, height: 620 };
    for (const lat of [0.01, 47.62, 64.1]) {
      const at = { lat, lng: -122.35 };
      const blocks = blocksInView(data, DAY, at, size, 14);
      const perLng = 360 / (512 * 2 ** 14);
      const corner = { lat: lat + (size.height / 2) * perLng * Math.cos((lat * Math.PI) / 180) * 0.98, lng: at.lng + (size.width / 2) * perLng * 0.98 };
      expect(blocks.some((b) => b.cell === streetCell(corner))).toBe(true);
      expect(blocks.length).toBeLessThan(340);
    }
  });
});

describe('where the player is', () => {
  it('reaches the block they stand on, plus any within 30 m of its edge', () => {
    const middle = decode(CELL);
    expect(reachableCells(middle)).toEqual([CELL]);
    const b = cellBounds(CELL);
    const nearTop = { lat: b.maxLat - 10 / 111_320, lng: middle.lng };
    expect(reachableCells(nearTop)).toHaveLength(2);
    expect(reachableCells(nearTop)[0]).toBe(CELL);
    expect(reachableCells({ lat: b.maxLat, lng: b.maxLng })).toHaveLength(4);
    expect(reachableCells({ lat: b.maxLat + (STREET_REACH_M - 5) / 111_320, lng: middle.lng })).toContain(CELL);
    expect(reachableCells({ lat: b.maxLat + (STREET_REACH_M + 10) / 111_320, lng: middle.lng })).not.toContain(CELL);
  });

  it('says which way a block lies', () => {
    expect(compass(SEATTLE, { lat: SEATTLE.lat + 0.01, lng: SEATTLE.lng })).toBe('north');
    expect(compass(SEATTLE, { lat: SEATTLE.lat, lng: SEATTLE.lng - 0.01 })).toBe('west');
    expect(compass(SEATTLE, { lat: SEATTLE.lat - 0.005, lng: SEATTLE.lng + 0.0074 })).toBe('southeast');
  });

  it('pauses for a fuzzy fix or driving speed', () => {
    expect(positionProblem({ accuracy: 12, speed: 1.4 })).toBeNull();
    expect(positionProblem({ accuracy: null, speed: null })).toBeNull();
    expect(positionProblem({ accuracy: 200, speed: 1 })).toBe('fuzzy');
    expect(positionProblem({ accuracy: 10, speed: 15 })).toBe('moving');
  });

  it('works out speed only over a few seconds, leaving out what the fixes’ accuracy could explain', () => {
    const a = { ...SEATTLE, accuracy: 20, at: 0 };
    const north = (m: number) => SEATTLE.lat + m / 111_195;
    // Standing still, the fix wobbling 16 m: not driving.
    expect(speedBetween(a, { lat: north(16), lng: SEATTLE.lng, accuracy: 20, at: 6000 })).toBe(0);
    // Too close in time to tell.
    expect(speedBetween(a, { lat: north(100), lng: SEATTLE.lng, accuracy: 5, at: 2000 })).toBeNull();
    // 225 m in 10 s, ±25 m between them: 20 m/s, driving.
    expect(speedBetween(a, { lat: north(225), lng: SEATTLE.lng, accuracy: 5, at: 10_000 })).toBeCloseTo(20, 0);
  });
});

describe('a day', () => {
  it('starts with two private pocket cards and its own number of plays', () => {
    const s = newStreetSession(data, DAY, 'me', NOON);
    expect(s.run.hand).toEqual(pocketCards(DAY, 'me'));
    expect(s.run.hand).toHaveLength(2);
    expect(s.run.hand[0].id).not.toBe(s.run.hand[1].id);
    expect(pocketCards(DAY, 'you')).not.toEqual(s.run.hand);
    expect(s.run).toMatchObject({ drawPile: [], discardsRemaining: 0, playsRemaining: STREET_PLAYS, phase: 'playing', upgrades: [] });
    expect(s.run.challenge).toEqual({ id: streetRunId(DAY), scoreAttack: true, plays: STREET_PLAYS });
    expect(s).toMatchObject({ day: DAY, taken: [], kept: null });
  });

  it('picks up only from a block in reach, with a fix that is sure and slow enough', () => {
    const s = dayWith('Ah Kh');
    const b = blockOf(card('7c'));
    expect(pickupProblem(data, s, b, on(b), NOON)).toBeNull();
    expect(pickupProblem(data, s, b, null, NOON)).toBe('no_fix');
    expect(pickupProblem(data, s, b, { ...on(b), stale: true }, NOON)).toBe('no_fix');
    expect(pickupProblem(data, s, b, { ...on(b), accuracy: 300 }, NOON)).toBe('fuzzy');
    expect(pickupProblem(data, s, b, { ...on(b), speed: 20 }, NOON)).toBe('moving');
    expect(pickupProblem(data, s, b, { ...on(b), lat: b.center.lat + 0.01 }, NOON)).toBe('out_of_reach');
    expect(pickupProblem(data, s, b, on(b), NOON + 86_400_000)).toBe('over');
    // A swap can't get past reach: the sheet stays open while the player walks off.
    const full = dayWith('2h 3h 4h 5h 6h 7h 8h');
    expect(() => takeBlock(data, full, b, { ...on(b), lat: b.center.lat + 0.01 }, NOON, '2h')).toThrow(RuleError);
  });

  it('takes each block once, never two of the same card, and swaps when the hand is full', () => {
    const b = blockOf(card('7c'));
    let s = takeBlock(data, dayWith('Ah Kh'), b, on(b), NOON);
    expect(s.run.hand.map((c) => c.id)).toEqual(['Ah', 'Kh', '7c']);
    expect(s.taken).toEqual([CELL]);
    expect(pickupProblem(data, s, b, on(b), NOON)).toBe('taken');
    // Another 7♣ block, with the 7♣ already in hand.
    expect(pickupProblem(data, dayWith('7c'), b, on(b), NOON)).toBe('held');

    const full = dayWith('2h 3h 4h 5h 6h 7h 8h');
    const nine = blockOf(card('9h'));
    expect(pickupProblem(data, full, nine, on(nine), NOON)).toBe('full');
    expect(() => takeBlock(data, full, nine, on(nine), NOON)).toThrow(RuleError);
    s = takeBlock(data, full, nine, on(nine), NOON, '2h');
    expect(s.run.hand.map((c) => c.id)).toEqual(['3h', '4h', '5h', '6h', '7h', '8h', '9h']);
    // A card let go is a discard: Recycler and Double Down see it.
    expect(s.run).toMatchObject({ discardedThisRound: 1, discardedSinceLastHand: true });
  });

  it('collects special cards up to five, and lets one go for another', () => {
    const mirror = blockOf({ kind: 'special', upgrade: 'mirror' });
    let s = takeBlock(data, dayWith('Ah', ['wildfire', 'greed', 'echo', 'chaos']), mirror, on(mirror), NOON);
    expect(s.run.upgrades).toEqual(['wildfire', 'greed', 'echo', 'chaos', 'mirror']);
    const glitch = blockOf({ kind: 'special', upgrade: 'glitch' });
    s = { ...s, taken: [] };
    expect(pickupProblem(data, s, glitch, on(glitch), NOON)).toBe('full');
    expect(pickupProblem(data, s, blockOf({ kind: 'special', upgrade: 'echo' }), on(glitch), NOON)).toBe('held');
    s = takeBlock(data, s, glitch, on(glitch), NOON, 'greed');
    expect(s.run.upgrades).toEqual(['wildfire', 'echo', 'chaos', 'mirror', 'glitch']);
    // Letting a special card go isn't a discard.
    expect(s.run.discardedThisRound).toBe(0);
  });

  it('plays hands from what was picked up, and ends after the last play', () => {
    let run = dayWith('Ah As Kh Ks 2c 3d 9c').run;
    const scores: number[] = [];
    const play = (ids: string[]) => {
      const r = playHand(data, run, ids, NOON);
      scores.push(r.result.score);
      run = r.run;
      return r.result;
    };
    expect(play(['Ah', 'As', 'Kh', 'Ks']).handType).toBe('two_pair');
    // No deck: played cards are gone, nothing is dealt in their place.
    expect(run.hand.map((c) => c.id)).toEqual(['2c', '3d', '9c']);
    play(['2c']);
    expect(run.phase).toBe('playing');
    play(['9c']);
    expect(run.phase).toBe('won');
    expect(run.totalScore).toBe(scores[0] + scores[1] + scores[2]);
    expect(run.stats.bestHand?.handType).toBe('two_pair');
  });

  it('knows which day to show: today, or an earlier one whose card is still to keep', () => {
    const today = dayWith('Ah');
    expect(currentSession(today, NOON)).toBe(today);
    expect(currentSession(null, NOON)).toBeNull();
    const tomorrow = NOON + 86_400_000;
    // An earlier day nobody played: a new deal.
    expect(dayOver(today, tomorrow)).toBe(true);
    expect(currentSession(today, tomorrow)).toBeNull();
    // Played but not kept: its card comes first, even after midnight.
    const played = { ...today, run: playHand(data, today.run, ['Ah'], NOON).run };
    expect(toKeep(played, tomorrow)).toBe(true);
    expect(currentSession(played, tomorrow)).toBe(played);
    expect(currentSession({ ...played, kept: 'Ah' }, tomorrow)).toBeNull();
  });
});

describe('the best hand and route hints', () => {
  it('finds the best hand the cards can play, counting only what is certain', () => {
    const best = bestPlay(data, dayWith('2h 5h 9h Jh Kh Ks Kd').run);
    expect(best?.handType).toBe('flush');
    expect(best?.cards.map((c) => c.id).sort()).toEqual(['2h', '5h', '9h', 'Jh', 'Kh'].sort());
    expect(bestPlay(data, dayWith('').run)).toBeNull();
    // Special cards count: with Greed, three kings beat a small flush.
    expect(bestPlay(data, dayWith('2h 3h 4h 6h 8h Ks Kd Kc', ['greed']).run)?.handType).toBe('three_of_a_kind');
  });

  it('says what a block’s card would make, or nothing when it adds no better combination', () => {
    const run = dayWith('2h 5h 9h Jh Ks Kd').run;
    expect(bestHandType(data, run.hand, run.upgrades)).toBe('pair');
    expect(wouldMake(data, run, cards('3h')[0])).toBe('flush');
    expect(wouldMake(data, run, cards('Kc')[0])).toBe('three_of_a_kind');
    expect(wouldMake(data, run, cards('4c')[0])).toBeNull();
    expect(wouldMake(data, run, cards('Ks')[0])).toBeNull(); // already held
    // A small hand: the card is weighed with all of it.
    expect(wouldMake(data, dayWith('Ah').run, cards('As')[0])).toBe('pair');
    // Wild Card makes a flush of four, but a flush still takes five cards.
    expect(bestHandType(data, cards('2h 5h 9h Jh'), ['wild_card'])).toBe('high_card');
    expect(bestHandType(data, cards('2h 5h 9h Jh 4c'), ['wild_card'])).toBe('flush');
  });
});

describe('the day’s reward', () => {
  it('rises with the score', () => {
    expect(streetTier(0)).toEqual({ tier: STREET_TIERS[0], next: STREET_TIERS[1] });
    expect(streetTier(STREET_TIERS[1].score).tier).toBe(STREET_TIERS[1]);
    expect(streetTier(STREET_TIERS[3].score + 1)).toEqual({ tier: STREET_TIERS[3], next: null });
  });

  it('offers each card of the best hand, a shiny one as it was found', () => {
    let run = dayWith('Qh Qs 7c').run;
    run = { ...run, hand: [...run.hand, { ...cards('7d')[0], variant: 'foil' }] };
    run = playHand(data, run, ['Qh', 'Qs', '7c', '7d'], NOON).run;
    const offer = streetRewards(data, run, DAY, 'me');
    expect(offer.map((r) => r.card.id)).toEqual(['Qh', 'Qs', '7c', '7d']);
    expect(offer[3].card.variant).toBe('foil');
    expect(offer.every((r) => getVariant(data, r.card.variant).rarity === r.rarity)).toBe(true);
    expect(streetRewards(data, run, DAY, 'me')).toEqual(offer);
    // A high score draws epic or better.
    const rich = { ...run, totalScore: STREET_TIERS[3].score };
    expect(streetRewards(data, rich, DAY, 'me').slice(0, 3).every((r) => r.rarity === 'epic' || r.rarity === 'legendary')).toBe(true);
    expect(streetRewards(data, { ...run, stats: { ...run.stats, bestHand: null } }, DAY, 'me')).toEqual([]);
  });
});
