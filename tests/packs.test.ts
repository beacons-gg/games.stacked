import { DAILY_PACK, dailyPeriod, drawPack, nextDailyReset, type PackDefinition } from '@/collection/packs';
import { cardFromId, DEFAULT_GAME_DATA as data, getVariant, type Rarity } from '@/game';
import { describe, expect, it } from 'vitest';

describe('daily pack draw', () => {
  it('is the same for the same install and day, different otherwise', () => {
    const a = drawPack(data, DAILY_PACK, 'install-1:2026-11-25');
    expect(drawPack(data, DAILY_PACK, 'install-1:2026-11-25')).toEqual(a);
    expect(drawPack(data, DAILY_PACK, 'install-1:2026-11-26')).not.toEqual(a);
    expect(drawPack(data, DAILY_PACK, 'install-2:2026-11-25')).not.toEqual(a);
  });

  it('holds exactly the pack size, never the same card twice, each variant on a card it can be on', () => {
    for (let i = 0; i < 2000; i++) {
      const pack = drawPack(data, DAILY_PACK, `seed-${i}`);
      expect(pack).toHaveLength(DAILY_PACK.cards);
      expect(new Set(pack.map((c) => c.card)).size).toBe(DAILY_PACK.cards);
      for (const c of pack) {
        const v = getVariant(data, c.variant);
        expect(v.rarity).toBe(c.rarity);
        if (v.ranks) expect(v.ranks).toContain(cardFromId(c.card)!.rank);
      }
    }
  });

  it('follows the rarity weights', () => {
    const counts: Partial<Record<Rarity, number>> = {};
    const n = 20_000;
    for (let i = 0; i < n; i++) for (const c of drawPack(data, DAILY_PACK, `w-${i}`)) counts[c.rarity] = (counts[c.rarity] ?? 0) + 1;
    const total = Object.values(DAILY_PACK.rarityWeights).reduce((a, b) => a + b, 0);
    for (const r of ['common', 'uncommon', 'rare'] as Rarity[]) {
      expect(Math.abs((counts[r] ?? 0) / (n * DAILY_PACK.cards) - DAILY_PACK.rarityWeights[r] / total)).toBeLessThan(0.015);
    }
    expect(counts.legendary ?? 0).toBeGreaterThan(0);
  });

  it('can be limited to some variants (a themed or store pack)', () => {
    const royalOnly: PackDefinition = { ...DAILY_PACK, id: 'court', variants: ['royal'] };
    const pack = drawPack(data, royalOnly, 'x');
    expect(pack.every((c) => c.variant === 'royal')).toBe(true);
  });

  it('the day is the player’s local date and ends at their midnight', () => {
    const t = Date.parse('2026-11-25T23:30:00Z');
    // The player's local day, whatever time zone the test runs in.
    const local = new Date(t);
    const pad = (n: number) => String(n).padStart(2, '0');
    expect(dailyPeriod(t)).toBe(`${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}`);
    const next = nextDailyReset(t);
    expect(new Date(next).getHours()).toBe(0);
    expect(next - t).toBeGreaterThan(0);
    expect(next - t).toBeLessThanOrEqual(24 * 3600_000);
    expect(dailyPeriod(next)).not.toBe(dailyPeriod(t));
    expect(dailyPeriod(next - 1)).toBe(dailyPeriod(t));
  });
});

describe('pack card backs', () => {
  it('about 1 in 6 cards is Art Deco, and adding backs never changed which cards a seed draws', () => {
    let deco = 0;
    let n = 0;
    for (let i = 0; i < 2000; i++) {
      for (const c of drawPack(data, DAILY_PACK, `s${i}`)) {
        n++;
        if (c.back === 'back-deco') deco++;
      }
    }
    expect(deco / n).toBeGreaterThan(0.13);
    expect(deco / n).toBeLessThan(0.2);
    const without = drawPack(data, { ...DAILY_PACK, backWeights: undefined }, 'same');
    expect(drawPack(data, DAILY_PACK, 'same').map((c) => [c.card, c.variant])).toEqual(without.map((c) => [c.card, c.variant]));
    expect(without.every((c) => c.back === 'back-classic')).toBe(true);
  });
});
