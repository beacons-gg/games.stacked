import type { StreetMapBlock } from '@/components/street-map-shared';
import { DEFAULT_GAME_DATA as data } from '@/game';
import { blocksInView } from '@/world/street';
import { expect, it, vi } from 'vitest';

// The theme loads font files, which Node can't read.
vi.mock('@expo-google-fonts/playfair-display/700Bold', () => ({ PlayfairDisplay_700Bold: 0 }));
vi.mock('@expo-google-fonts/playfair-display/900Black', () => ({ PlayfairDisplay_900Black: 0 }));
vi.mock('react-native', () => ({ Platform: { select: (o: Record<string, unknown>) => o.default } }));

const { detailAt, dotData, gridData, STREET_ZOOM } = await import('@/components/street-map-shared');

const blocks = blocksInView(data, '2026-12-07', { lat: 47.6205, lng: -122.3493 }, { width: 400, height: 600 }, 15).map((b, i): StreetMapBlock => ({ ...b, taken: i === 0, held: i === 2, reachable: i < 3, hint: i === 1 ? 'pair' : null }));

it('with cards, every block is outlined and there are no dots', () => {
  expect(gridData(blocks, null, 'card').features).toHaveLength(blocks.length);
  expect(dotData(blocks, 'card').features).toHaveLength(0);
});

it('with dots, only blocks in reach or picked are outlined, and every card still to pick up is a dot', () => {
  expect(gridData(blocks, blocks[9].cell, 'dot').features.map((f) => f.id)).toEqual([blocks[1].cell, blocks[2].cell, blocks[9].cell]);
  const dots = dotData(blocks, 'dot').features;
  expect(dots).toHaveLength(blocks.length - 1);
  expect(dots[0].properties).toEqual({ kind: 'hint' });
  // A card the player has is never a big or green dot.
  expect(dots[1].properties).toEqual({ kind: 'card' });
});

it('draws dots only at the furthest zooms, and never at the one the map opens at', () => {
  expect(detailAt(STREET_ZOOM, 'dot')).toBe('card');
  expect([18, 15, 14.7, 14.1, 13.9, 13.5].map((z) => detailAt(z, 'card'))).toEqual(['card', 'card', 'small', 'small', 'dot', 'dot']);
});

it('a zoom held at an edge doesn’t flip back and forth', () => {
  expect([detailAt(14.05, 'small'), detailAt(14.05, 'dot')]).toEqual(['small', 'dot']);
  expect([detailAt(14.85, 'card'), detailAt(14.85, 'small')]).toEqual(['card', 'small']);
});
