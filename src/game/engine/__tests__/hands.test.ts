import { describe, expect, it } from 'vitest';
import { evaluateHand, longestRankRun } from '../hands';
import { cards } from './helpers';

const type = (codes: string, wild = 0) => evaluateHand(cards(codes), { flushWildcards: wild }).handType;
const scoring = (codes: string) => evaluateHand(cards(codes)).scoringCards.map((c) => c.id);

describe('evaluateHand', () => {
  it.each([
    ['As', 'high_card'],
    ['2s 9h Kd', 'high_card'],
    ['7s 7h', 'pair'],
    ['7s 7h 2c 9d Kd', 'pair'],
    ['7s 7h 9c 9d', 'two_pair'],
    ['7s 7h 9c 9d Kd', 'two_pair'],
    ['7s 7h 7c', 'three_of_a_kind'],
    ['7s 7h 7c 2d 9d', 'three_of_a_kind'],
    ['3s 4h 5c 6d 7d', 'straight'],
    ['As 2h 3c 4d 5d', 'straight'],
    ['10s Jh Qc Kd Ad', 'straight'],
    ['2h 7h 9h Jh Kh', 'flush'],
    ['7s 7h 7c 9d 9s', 'full_house'],
    ['7s 7h 7c 7d', 'four_of_a_kind'],
    ['7s 7h 7c 7d Ks', 'four_of_a_kind'],
    ['5h 6h 7h 8h 9h', 'straight_flush'],
    ['Ah 2h 3h 4h 5h', 'straight_flush'],
  ])('%s is %s', (codes, expected) => {
    expect(type(codes)).toBe(expected);
  });

  it('does not wrap straights around the ace', () => {
    expect(type('Qs Kh Ac 2d 3d')).toBe('high_card');
  });

  it('needs five cards for straights and flushes', () => {
    expect(type('2h 7h 9h Jh')).toBe('high_card');
    expect(type('3s 4h 5c 6d')).toBe('high_card');
  });

  it('prefers the stronger combination', () => {
    expect(type('7s 7h 7c 9d 9s')).toBe('full_house'); // not trips
    expect(type('5h 6h 7h 8h 9h')).toBe('straight_flush'); // not flush
    expect(type('7h 3h 2h 9h Kh')).toBe('flush');
  });

  it('scores only the cards that form the combination', () => {
    expect(scoring('7s 2c 7h 9d Kd')).toEqual(['7s', '7h']);
    expect(scoring('7s 9c 7h 9d Kd')).toEqual(['7s', '9c', '7h', '9d']);
    expect(scoring('2s 9h Kd')).toEqual(['Kd']);
    expect(scoring('3s 4h 5c 6d 7d')).toHaveLength(5);
  });

  it('lets wildcards complete a flush with four of a suit', () => {
    expect(type('2h 7h 9h Jh Ks')).toBe('high_card');
    expect(type('2h 7h 9h Jh Ks', 1)).toBe('flush');
    expect(type('5h 6h 7h 8h 9s', 1)).toBe('straight_flush');
    expect(type('2h 7h 9h Js Ks', 1)).toBe('high_card'); // only three hearts
  });

  it('rejects empty and oversized hands', () => {
    expect(() => evaluateHand([])).toThrow();
    expect(() => evaluateHand(cards('2s 3s 4s 5s 6s 7s'))).toThrow();
  });
});

describe('longestRankRun', () => {
  it('finds consecutive ranks, ignoring duplicates', () => {
    const run = longestRankRun(cards('7s 7h 8c 9d 2s'));
    expect(run.length).toBe(3);
    expect(run.cards.map((c) => c.id)).toEqual(['7s', '7h', '8c', '9d']);
  });
  it('treats aces as low too', () => {
    expect(longestRankRun(cards('As 2h 3c')).cards.map((c) => c.id)).toEqual(['As', '2h', '3c']);
  });
  it('counts ranks, not cards: three of a kind is not a run', () => {
    expect(longestRankRun(cards('7s 7h 7c')).length).toBe(1);
  });
});
