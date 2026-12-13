import { describe, expect, it } from 'vitest';
import { nextGoalsTime, planReminders, wakingTime, wonNote } from '../plan';

/** A local time today (the tests run in the machine's timezone, like the app). */
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();

describe('reminders', () => {
  it('keeps reminders out of the night', () => {
    expect(wakingTime(at(2, 14, 30))).toBe(at(2, 14, 30));
    expect(wakingTime(at(2, 3))).toBe(at(2, 8));
    expect(wakingTime(at(2, 23, 15))).toBe(at(3, 8));
    expect(wakingTime(at(2, 22))).toBe(at(3, 8));
    expect(wakingTime(at(2, 8))).toBe(at(2, 8));
  });

  it('announces new objectives at 9:00 the next morning', () => {
    expect(nextGoalsTime(at(2, 0, 5))).toBe(at(3, 9));
    expect(nextGoalsTime(at(31, 20))).toBe(new Date(2027, 0, 1, 9).getTime());
  });

  it('plans the pack only while one is on its way', () => {
    const now = at(2, 12);
    expect(planReminders({ now, packReadyAt: at(3, 11) }).map((r) => [r.id, r.at])).toEqual([
      ['pack-ready', at(3, 11)],
      ['new-goals', at(3, 9)],
    ]);
    expect(planReminders({ now, packReadyAt: 0 }).map((r) => r.id)).toEqual(['new-goals']);
    expect(planReminders({ now, packReadyAt: at(3, 2) })[0].at).toBe(at(3, 8));
  });

  it('names one won card, counts several', () => {
    expect(wonNote(['Foil 7♥']).body).toContain('Foil 7♥');
    expect(wonNote(['a', 'b', 'c']).title).toBe('3 cards you left in stacks were won');
  });
});
