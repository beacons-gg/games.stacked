import type { StreetMapBlock } from '@/components/street-map-shared';
import { DEFAULT_GAME_DATA as data } from '@/game';
import { blocksAround } from '@/world/street';
import { expect, it, vi } from 'vitest';

// The theme loads font files, which Node can't read.
vi.mock('@expo-google-fonts/playfair-display/700Bold', () => ({ PlayfairDisplay_700Bold: 0 }));
vi.mock('@expo-google-fonts/playfair-display/900Black', () => ({ PlayfairDisplay_900Black: 0 }));
vi.mock('react-native', () => ({ Platform: { select: (o: Record<string, unknown>) => o.default } }));

const { dotData, gridData, isFar } = await import('@/components/street-map-shared');

const blocks = blocksAround(data, '2026-12-07', { lat: 47.6205, lng: -122.3493 }).map((b, i): StreetMapBlock => ({ ...b, taken: i === 0, reachable: i < 3, hint: i === 1 ? 'pair' : null }));

it('near, every block is outlined and there are no dots', () => {
  expect(gridData(blocks, null, false).features).toHaveLength(blocks.length);
  expect(dotData(blocks, false).features).toHaveLength(0);
});

it('far, only blocks in reach or picked are outlined, and every card still to pick up is a dot', () => {
  expect(gridData(blocks, blocks[9].cell, true).features.map((f) => f.id)).toEqual([blocks[1].cell, blocks[2].cell, blocks[9].cell]);
  const dots = dotData(blocks, true).features;
  expect(dots).toHaveLength(blocks.length - 1);
  expect(dots[0].properties).toEqual({ kind: 'hint' });
});

it('a zoom held at the edge doesn’t flip back and forth', () => {
  expect([isFar(14.5, false), isFar(14.3, false), isFar(14.5, true), isFar(14.7, true)]).toEqual([false, true, true, false]);
});
