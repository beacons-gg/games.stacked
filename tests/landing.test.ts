import { VARIANTS } from '@/game/data/variants';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('the landing page', () => {
  it('lists every card finish with the numbers the game uses', () => {
    const html = readFileSync('deploy/web/landing/index.html', 'utf8');
    const numbers = (s: string) => s.match(/\d+(\.\d+)?/g);
    const shown = [...html.matchAll(/<h3>(\w+)<\/h3><p>(.*?)<\/p>/g)].map(([, name, effect]) => [name, numbers(effect)]);
    expect(shown).toEqual(VARIANTS.map((v) => [v.name, numbers(v.description)]));
    // The heading says "Nine".
    expect(VARIANTS).toHaveLength(9);
  });
});
