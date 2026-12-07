/**
 * Every map's look: OpenFreeMap's dark style (map-base.json, as published) in
 * STACKED's colours. The stock one is near-black on black, hard to read
 * outdoors; here the land is bottle green, the streets brass and the water blue,
 * all darker than the cards and pins that lie on it.
 */
import type { StyleSpecification } from 'maplibre-gl';
import base from './map-base.json';

const C = {
  land: '#222D28',
  built: '#25312B',
  water: '#1C3B4D',
  park: '#2B4835',
  wood: '#294230',
  building: '#2E3B34',
  buildingEdge: '#3F4D44',
  path: '#46503F',
  rail: '#454D46',
  street: '#56594A',
  mainRoad: '#7A6B4B',
  motorway: '#9A8154',
  /** Beside the bigger roads, and around names. */
  shade: '#19211D',
  border: '#8A7350',
  streetName: '#C9B68D',
  placeName: '#EAD9B4',
  waterName: '#86A9BA',
} as const;

const fill = (color: string) => ({ 'fill-color': color });
const line = (color: string) => ({ 'line-color': color });
const name = (color: string) => ({ 'text-color': color, 'text-halo-color': C.shade });

/** The paint for a layer, by the start of its id: the first match wins. Anything not named here keeps its own paint. */
const PAINT: readonly (readonly [string, Record<string, unknown>])[] = [
  ['background', { 'background-color': C.land }],
  ['water_name', name(C.waterName)],
  ['waterway', line(C.water)],
  ['water', fill(C.water)],
  // Its pattern isn't in OpenFreeMap's sprite, and a layer with a missing pattern isn't drawn.
  ['landcover_wood', { ...fill(C.wood), 'fill-pattern': undefined }],
  ['landcover', fill(C.built)],
  ['landuse_park', fill(C.park)],
  ['landuse_residential', { ...fill(C.built), 'fill-opacity': 0.7 }],
  ['building', { ...fill(C.building), 'fill-outline-color': C.buildingEdge }],
  ['aeroway-area', fill(C.built)],
  ['aeroway-runway-casing', line(C.shade)],
  ['aeroway', line(C.street)],
  ['road_area_pier', fill(C.land)],
  ['road_pier', line(C.land)],
  ['highway_name', { ...name(C.streetName), 'text-halo-width': 1.2 }],
  ['highway_path', line(C.path)],
  ['highway_minor', line(C.street)],
  ['highway_major_casing', line(C.shade)],
  ['highway_major', line(C.mainRoad)],
  ['highway_motorway_casing', line(C.shade)],
  ['highway_motorway', line(C.motorway)],
  // The gaps in a railway's dashes.
  ['railway_transit_dashline', line(C.land)],
  ['railway_minor_dashline', line(C.land)],
  ['railway_dashline', line(C.land)],
  ['railway', line(C.rail)],
  ['boundary', line(C.border)],
  ['place', name(C.placeName)],
];

// Without 'font-faces' (unused), which the web and native map libraries type differently.
export const MAP_STYLE = {
  ...base,
  layers: base.layers.map((l) => {
    const paint = { ...l.paint, ...PAINT.find(([id]) => l.id.startsWith(id))?.[1] };
    return { ...l, paint: Object.fromEntries(Object.entries(paint).filter(([, v]) => v !== undefined)) };
  }),
} as unknown as Omit<StyleSpecification, 'font-faces'>;
