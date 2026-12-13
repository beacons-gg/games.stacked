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
  /** The player has this card already. */
  held: boolean;
  /** Close enough to pick up now, and worth having. */
  reachable: boolean;
  /** The better combination this block's card would bring into reach. */
  hint: HandTypeId | null;
}

export interface StreetMapProps {
  /** Where the map looks: it eases there whenever this changes (following the player, or the cross hairs). */
  center: Point;
  /** The player, when known. */
  you: StreetFix | null;
  blocks: StreetMapBlock[];
  selected: string | null;
  /** A tap on a block: its card, or anywhere on it. */
  onBlockPress: (cell: string) => void;
  /** The map settled after the player panned or zoomed it: its centre. */
  onMoved?: (center: Point) => void;
  /** How the blocks' cards are drawn. `onDetail` says when the zoom calls for another, so `blocks` can reach further. */
  detail: MapDetail;
  onDetail: (detail: MapDetail) => void;
  /** How far the header covers the top of the map: `center` sits in the middle of the rest. */
  top?: number;
  /** How far the block panel covers the bottom, while it's open: the attribution stays above it. */
  panel?: number;
  style?: ViewStyle;
}

/** Street level: a block is a few dozen points across, room for its card, and a dozen or so blocks show at once. */
export const STREET_ZOOM = 15.5;
export const STREET_MIN_ZOOM = 13.5;
export const STREET_MAX_ZOOM = 18.5;

/** The whole card; a smaller one, once the blocks get close together; only at the furthest zooms, where even those would touch, a dot. */
export type MapDetail = 'card' | 'small' | 'dot';
/** The furthest zoom each is drawn at. */
export const DETAIL_ZOOM: Record<MapDetail, number> = { card: 14.8, small: 14, dot: STREET_MIN_ZOOM };
/** What a zoom calls for. Coming back in takes a little more than going out, so a pinch held at the edge doesn't flicker. */
export function detailAt(zoom: number, was: MapDetail): MapDetail {
  if (zoom < DETAIL_ZOOM.small + (was === 'dot' ? 0.15 : 0)) return 'dot';
  return zoom < DETAIL_ZOOM.card + (was === 'card' ? 0 : 0.15) ? 'small' : 'card';
}

/** The card lying on a block: its size on the map, in points. */
export const MAP_CARD_W = 26;
export const MAP_CARD_H = 36;
export const SMALL_CARD_W = 20;
export const SMALL_CARD_H = 28;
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
const hintLabel = (t: HandTypeId) => `↑ ${SHORT[t]}`;

/**
 * How a block's card is drawn, the same on both maps: a playing card (cream,
 * suit-coloured; a shiny one edged in its variant) or a special card; lifted
 * and gold-edged in reach, faded once taken.
 */
export function blockLook(block: StreetMapBlock, selected: boolean) {
  const lit = block.reachable && !block.taken;
  const state = block.taken ? ', picked up' : `${lit ? ', in reach' : ''}${block.hint ? `, would make ${data.hands[block.hint].name}` : ''}`;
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

/** The blocks as outlines: one in reach glows gold, the selected one is ringed, taken ones fade. With dots, only the first two. */
export function gridData(blocks: readonly StreetMapBlock[], selected: string | null, detail: MapDetail): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: (detail === 'dot' ? blocks.filter((b) => b.cell === selected || (b.reachable && !b.taken)) : blocks).map((b) => ({
      type: 'Feature',
      id: b.cell,
      properties: { state: b.cell === selected ? 'selected' : b.taken ? 'taken' : b.reachable ? 'reach' : 'plain' },
      geometry: { type: 'Polygon', coordinates: [ring(b.bounds)] },
    })),
  };
}

/** Each card still to pick up as a dot: big for one that would improve the hand, green for a bonus card the player doesn't have, tiny for the rest. */
export function dotData(blocks: readonly StreetMapBlock[], detail: MapDetail): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: (detail === 'dot' ? blocks.filter((b) => !b.taken) : []).map((b) => ({
      type: 'Feature',
      properties: { kind: b.hint ? 'hint' : b.held ? 'card' : b.find.kind },
      geometry: { type: 'Point', coordinates: [b.center.lng, b.center.lat] },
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
export const DOTS = {
  'circle-radius': ['match', ['get', 'kind'], 'hint', 6, 'special', 5, 2.5],
  'circle-color': ['match', ['get', 'kind'], 'hint', palette.paleGold, 'special', palette.sage, palette.cream],
  'circle-opacity': ['match', ['get', 'kind'], 'card', 0.5, 1],
  'circle-stroke-color': palette.ink,
  'circle-stroke-width': ['match', ['get', 'kind'], 'card', 0, 1.5],
} as const;
export const ACCURACY_FILL = { 'fill-color': palette.sage, 'fill-opacity': 0.12 } as const;
