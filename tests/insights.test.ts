import { cardInsights, objectivesFor, scoreExamples, upgradeSynergies, variantOdds } from '@/collection/insights';
import { DAILY_PACK, REWARD_PACK, REWARD_RARE_PACK } from '@/collection/packs';
import { DEFAULT_GAME_DATA as data } from '@/game';
import { ACHIEVEMENTS, DAILY_OBJECTIVES } from '@/progress/data';
import { describe, expect, it } from 'vitest';

const ALL = [...DAILY_OBJECTIVES, ...ACHIEVEMENTS];

describe('card insights', () => {
  it('scores real example hands, plain against the variant', () => {
    const ex = scoreExamples(data, '7h', 'foil');
    expect(ex.map((e) => e.hand)).toEqual(['pair', 'three_of_a_kind', 'flush']);
    // Pair of 7s: (10 + 7 + 7) chips × 2 mult = 48; Foil adds +2 mult → 24 × 4 = 96.
    expect(ex[0]).toMatchObject({ label: 'Pair of 7s', plain: 48, boosted: 96, average: false });
    for (const e of ex) expect(e.boosted).toBeGreaterThan(e.plain);
  });

  it('builds a flush that is never a straight, for every rank', () => {
    for (const card of ['2s', '3h', '5d', '7c', '9s', '10h', 'Jd', 'Qc', 'Ks', 'Ah']) {
      expect(scoreExamples(data, card, 'brass').map((e) => e.hand)).toContain('flush');
    }
  });

  it('shows Inferno adding nothing to a pair but a lot to a heart flush', () => {
    const ex = scoreExamples(data, '9h', 'inferno');
    expect(ex.find((e) => e.hand === 'pair')!.boosted).toBe(ex.find((e) => e.hand === 'pair')!.plain);
    const flush = ex.find((e) => e.hand === 'flush')!;
    expect(flush.boosted).toBeGreaterThan(flush.plain * 2);
  });

  it('averages chance variants', () => {
    const ex = scoreExamples(data, '7h', 'lucky');
    expect(ex[0].average).toBe(true);
    // Half the time the 7 scores twice: the average sits between never and always.
    expect(ex[0].boosted).toBeGreaterThan(ex[0].plain);
    expect(ex[0].boosted).toBeLessThan(ex[0].plain + 7 * 2 * 2);
  });

  it('finds the special cards a card triggers', () => {
    const ids = (card: string, variant: string) => upgradeSynergies(data, card, variant).map((s) => s.upgrade.id);
    expect(ids('7h', 'foil')).toEqual(expect.arrayContaining(['lucky_seven', 'wildfire', 'echo']));
    expect(ids('7h', 'foil')).not.toContain('greed');
    expect(ids('Ks', 'royal')).toEqual(expect.arrayContaining(['greed', 'royalty', 'echo']));
    expect(ids('Ks', 'royal')).not.toContain('wildfire');
    expect(ids('Jc', 'royal')).not.toContain('royalty'); // Royalty is Kings and Queens only
    expect(ids('9h', 'inferno')).toContain('wild_card');
    expect(upgradeSynergies(data, '5s', 'gilded').find((s) => s.upgrade.id === 'echo')!.why).toContain('×1.5');
  });

  it('finds the objectives a card counts toward', () => {
    const ids = (card: string) => objectivesFor(card, ALL).map((o) => o.id);
    expect(ids('7h')).toEqual(expect.arrayContaining(['red-carpet', 'lucky-seven', 'the-collector']));
    expect(ids('7s')).not.toContain('red-carpet');
    expect(ids('Qs')).toContain('face-off');
    expect(ids('2c')).toEqual(['the-collector']);
  });

  it('bundles everything with a tip', () => {
    const i = cardInsights(data, 'Kh', 'royal', ALL);
    expect(i.tip).toMatch(/Jacks, Queens and Kings/);
    expect(i.examples).toHaveLength(3);
  });

  it('gives pack odds per variant', () => {
    // 65% common, split between Brass and Copper.
    expect(variantOdds(data, DAILY_PACK, 'brass')).toBeCloseTo(0.325);
    expect(variantOdds(data, REWARD_PACK, 'brass')).toBe(0);
    expect(variantOdds(data, REWARD_RARE_PACK, 'gilded')).toBeCloseTo(0.02);
    const total = data.variants.reduce((n, v) => n + variantOdds(data, DAILY_PACK, v.id), 0);
    expect(total).toBeCloseTo(1);
  });
});
