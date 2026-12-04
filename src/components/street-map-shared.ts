import { DEFAULT_GAME_DATA as data, getUpgrade, rankLabel, suitSymbol, type HandTypeId } from '@/game';
import { colors, palette, rarityColors, suitColors, variantStyles } from '@/theme';
import type { StreetBlock, StreetFix } from '@/world/street';
import { destination, type BBox } from '@beaconsgg/geo';
import type { ViewStyle } from 'react-native';

type Point = { lat: number; lng: number };

/** Shared by the native (street-map.tsx) and web (street-map.web.tsx) Street Deal maps. */
export interface StreetMapBlock extends StreetBlock {
  /** Picked up today. */
  taken: boolean;
  /** Close enough to pick up now. */
  reachable: boolean;
  /** The better combination this block's card would bring into reach. */
  hint: HandTypeId | null;
}

export interface StreetMapProps {
  /** Where the map looks: it eases there whenever this changes (following the player, or ◎). */
  center: Point;
  /** The player, when known. */
  you: StreetFix | null;
  blocks: StreetMapBlock[];
  selected: string | null;
  onBlockPress: (cell: string) => void;
  /** The map settled after the player panned or zoomed it: its centre. */
  onMoved?: (center: Point) => void;
  /**
   * How much of the map is covered at the top and bottom (the header, the
   * floating panel): `center` sits in the middle of the rest, and the
   * attribution stays above the bottom.
   */
  padding?: { top: number; bottom: number };
  style?: ViewStyle;
}

/** The map uncovered. */
export const NO_PADDING = { top: 0, bottom: 0 };

/** Street level: a block is a few dozen points across, room for its card, and a dozen or so blocks show at once. */
export const STREET_ZOOM = 15.5;
export const STREET_MIN_ZOOM = 14.5;
export const STREET_MAX_ZOOM = 18.5;

/** The card lying on a block: its size on the map, in points. */
export const MAP_CARD_W = 26;
export const MAP_CARD_H = 36;
/** Room above the card for its hint ("↑ FLUSH"), kept even without one so cards sit on their block's centre. */
export const HINT_H = 13;

/** Hand names short enough for a hint over a card on the map. */
const SHORT: Record<HandTypeId, string> = {
  high_card: 'HIGH CARD',
  pair: 'PAIR',
  two_pair: 'TWO PAIR',
  three_of_a_kind: 'TRIPS',
  straight: 'STRAIGHT',
  flush: 'FLUSH',
  full_house: 'FULL HOUSE',
  four_of_a_kind: 'QUADS',
  straight_flush: 'STR. FLUSH',
};
export const hintLabel = (t: HandTypeId) => `↑ ${SHORT[t]}`;

/**
 * How a block's card is drawn, the same on both maps: a playing card (cream,
 * suit-coloured; a shiny one edged in its variant) or a special card; lifted
 * and gold-edged in reach, faded once taken.
 */
export function blockLook(block: StreetMapBlock, selected: boolean) {
  const lit = block.reachable && !block.taken;
  const state = block.taken ? ', picked up' : lit ? ', in reach' : '';
  const base = (() => {
    if (block.find.kind === 'special') {
      const u = getUpgrade(data, block.find.upgrade);
      const r = rarityColors[u.rarity];
      return { top: u.icon, bottom: '★', ink: colors.text, bottomInk: colors.goldEdge, face: r.bg, edge: r.edge, edgeWidth: 1.5, label: `${u.name}, a ${r.label.toLowerCase()} bonus card` };
    }
    const c = block.find.card;
    const v = c.variant ? variantStyles[c.variant] : undefined;
    const ink = suitColors[c.suit];
    return {
      top: rankLabel(c.rank),
      bottom: suitSymbol(c.suit),
      ink,
      bottomInk: ink,
      face: colors.cardFace,
      edge: v?.edge ?? palette.antiqueGold,
      edgeWidth: v ? 2.5 : 1,
      label: `${v ? `${v.tag.toLowerCase()} ` : ''}${rankLabel(c.rank)} of ${c.suit}`,
    };
  })();
  return {
    ...base,
    lit,
    label: base.label + state,
    hint: block.hint && !block.taken ? hintLabel(block.hint) : null,
    edge: selected ? colors.text : lit ? colors.goldEdge : base.edge,
    edgeWidth: selected || lit ? 2 : base.edgeWidth,
  };
}

/** What a block's marker shows, as one string: both maps redraw a marker only when it changes. */
export const blockKey = (b: StreetMapBlock, selected: boolean) => `${JSON.stringify(b.find)}|${b.taken}|${b.reachable}|${b.hint}|${selected}`;

const ring = (b: BBox): [number, number][] => [
  [b.minLng, b.minLat],
  [b.maxLng, b.minLat],
  [b.maxLng, b.maxLat],
  [b.minLng, b.maxLat],
  [b.minLng, b.minLat],
];

/** The blocks as outlines: one in reach glows gold, the selected one is ringed, taken ones fade. */
export function gridData(blocks: readonly StreetMapBlock[], selected: string | null): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: blocks.map((b) => ({
      type: 'Feature',
      id: b.cell,
      properties: { state: b.cell === selected ? 'selected' : b.taken ? 'taken' : b.reachable ? 'reach' : 'plain' },
      geometry: { type: 'Polygon', coordinates: [ring(b.bounds)] },
    })),
  };
}

/** How sure the fix is, as a circle around the player. */
export function accuracyData(you: StreetFix | null): GeoJSON.FeatureCollection {
  if (!you?.accuracy) return { type: 'FeatureCollection', features: [] };
  const coords = Array.from({ length: 41 }, (_, i) => {
    const p = destination(you, (i * 360) / 40, you.accuracy!);
    return [p.lng, p.lat];
  });
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [coords] } }] };
}

/** The grid's paint, the same on both maps (MapLibre style expressions). */
export const GRID_FILL = {
  'fill-color': ['match', ['get', 'state'], 'reach', palette.brass, 'selected', palette.cream, palette.brass],
  'fill-opacity': ['match', ['get', 'state'], 'reach', 0.22, 'selected', 0.12, 'taken', 0, 0.05],
} as const;
export const GRID_LINE = {
  'line-color': ['match', ['get', 'state'], 'selected', palette.cream, palette.brass],
  'line-opacity': ['match', ['get', 'state'], 'reach', 0.95, 'selected', 0.9, 'taken', 0.12, 0.3],
  'line-width': ['match', ['get', 'state'], 'reach', 2, 'selected', 2, 0.7],
} as const;
export const ACCURACY_FILL = { 'fill-color': palette.sage, 'fill-opacity': 0.12 } as const;
