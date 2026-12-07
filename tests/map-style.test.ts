import { MAP_STYLE } from '@/world/map-style';
import base from '@/world/map-base.json';
import { expect, it } from 'vitest';

/** Layers drawn with an icon only: they have no colour to change. */
const ICONS = ['road_oneway', 'road_oneway_opposite'];

it('recolours every layer of the base style, and changes nothing else about it', () => {
  const colours = (paint: object) => Object.entries(paint).filter(([k]) => k.endsWith('-color'));
  MAP_STYLE.layers.forEach((l, i) => {
    const was = base.layers[i];
    expect({ ...l, paint: null }).toEqual({ ...was, paint: null });
    if (ICONS.includes(l.id)) return;
    expect(colours(l.paint ?? {}).length, l.id).toBeGreaterThan(0);
    for (const [k, v] of colours(l.paint ?? {})) expect(v, `${l.id} ${k}`).not.toEqual((was.paint as Record<string, unknown>)[k]);
  });
});
