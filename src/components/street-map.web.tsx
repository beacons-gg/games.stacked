import 'maplibre-gl/dist/maplibre-gl.css';
import { colors, radius } from '@/theme';
import { WORLD_CONFIG } from '@/world/config';
import maplibregl from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  accuracyData,
  ACCURACY_FILL,
  blockKey,
  blockLook,
  dotData,
  DOTS,
  GRID_FILL,
  GRID_LINE,
  gridData,
  HINT_H,
  isFar,
  MAP_CARD_H,
  MAP_CARD_W,
  STREET_MAX_ZOOM,
  STREET_MIN_ZOOM,
  STREET_ZOOM,
  type StreetMapBlock,
  type StreetMapProps,
} from './street-map-shared';
import { ME_DOT } from './world-map-shared';
import { streetCell } from '@/world/street';

/** The Street Deal map (web): maplibre-gl with the same grid and cards as the native map. */
export function StreetMap({ center, you, blocks, selected, onBlockPress, onMoved, far, onFar, top = 0, panel = 0, style }: StreetMapProps) {
  const container = useRef<View>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const loaded = useRef(false);
  const cards = useRef(new Map<string, { marker: maplibregl.Marker; key: string }>());
  const me = useRef<maplibregl.Marker | null>(null);
  const press = useRef(onBlockPress);
  const moved = useRef(onMoved);
  const setFar = useRef(onFar);
  useEffect(() => {
    press.current = onBlockPress;
    moved.current = onMoved;
    setFar.current = onFar;
  }, [onBlockPress, onMoved, onFar]);
  // The latest data, for the layers added once the style has loaded.
  const latest = useRef({ blocks, selected, you, far });
  useEffect(() => {
    latest.current = { blocks, selected, you, far };
  }, [blocks, selected, you, far]);

  useEffect(() => {
    const el = container.current as unknown as HTMLElement | null;
    if (!el) return;
    const m = new maplibregl.Map({
      container: el,
      style: WORLD_CONFIG.mapStyle,
      center: [center.lng, center.lat],
      zoom: STREET_ZOOM,
      minZoom: STREET_MIN_ZOOM,
      maxZoom: STREET_MAX_ZOOM,
      attributionControl: { compact: true },
    });
    // Opens centred in what the header leaves, rather than easing there.
    m.setPadding({ top, bottom: 0, left: 0, right: 0 });
    map.current = m;
    const markers = cards.current;
    m.on('load', () => {
      el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
      const { blocks: b, selected: s, you: y, far: f } = latest.current;
      m.addSource('street-grid', { type: 'geojson', data: gridData(b, s, f) });
      m.addLayer({ id: 'street-fill', type: 'fill', source: 'street-grid', paint: GRID_FILL as never });
      m.addLayer({ id: 'street-line', type: 'line', source: 'street-grid', paint: GRID_LINE as never });
      m.addSource('street-dots', { type: 'geojson', data: dotData(b, f) });
      m.addLayer({ id: 'street-dots', type: 'circle', source: 'street-dots', paint: DOTS as never });
      m.addSource('street-you', { type: 'geojson', data: accuracyData(y) });
      m.addLayer({ id: 'street-accuracy', type: 'fill', source: 'street-you', paint: ACCURACY_FILL });
      loaded.current = true;
    });
    m.on('zoom', () => {
      const now = isFar(m.getZoom(), latest.current.far);
      if (now !== latest.current.far) setFar.current(now);
    });
    // Anywhere on a block picks it, not only its card.
    m.on('click', (e) => press.current(streetCell(e.lngLat)));
    m.on('moveend', (e) => {
      if (!e.originalEvent) return;
      const c = m.getCenter();
      moved.current?.({ lat: c.lat, lng: c.lng });
    });
    return () => {
      markers.clear();
      me.current = null;
      loaded.current = false;
      m.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- created once; later centres ease in below
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    m.easeTo({ center: [center.lng, center.lat], padding: { top, bottom: 0, left: 0, right: 0 }, duration: 500 });
  }, [center.lat, center.lng, top]);

  // The attribution stays above whatever covers the bottom of the map.
  useEffect(() => {
    const corner = map.current?.getContainer().querySelector<HTMLElement>('.maplibregl-ctrl-bottom-right');
    if (corner) corner.style.bottom = `${panel}px`;
  }, [panel]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (loaded.current) {
      (m.getSource('street-grid') as maplibregl.GeoJSONSource | undefined)?.setData(gridData(blocks, selected, far));
      (m.getSource('street-dots') as maplibregl.GeoJSONSource | undefined)?.setData(dotData(blocks, far));
    }
    // Markers are kept by block and redrawn only when what they show changes.
    const seen = new Set<string>();
    for (const b of far ? [] : blocks) {
      seen.add(b.cell);
      const key = blockKey(b, b.cell === selected);
      const had = cards.current.get(b.cell);
      if (had?.key === key) continue;
      had?.marker.remove();
      const marker = new maplibregl.Marker({ element: cardElement(b, b.cell === selected, () => press.current(b.cell)), anchor: 'center' }).setLngLat([b.center.lng, b.center.lat]).addTo(m);
      cards.current.set(b.cell, { marker, key });
    }
    for (const [cell, { marker }] of cards.current) {
      if (seen.has(cell)) continue;
      marker.remove();
      cards.current.delete(cell);
    }
  }, [blocks, selected, far]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (loaded.current) (m.getSource('street-you') as maplibregl.GeoJSONSource | undefined)?.setData(accuracyData(you));
    if (!you) {
      me.current?.remove();
      me.current = null;
      return;
    }
    if (!me.current) {
      const el = document.createElement('div');
      el.setAttribute('aria-label', 'You');
      Object.assign(el.style, {
        // The same dot as on the World map.
        width: `${ME_DOT}px`,
        height: `${ME_DOT}px`,
        borderRadius: '50%',
        background: colors.chips,
        border: `2px solid ${colors.text}`,
        boxSizing: 'border-box',
        boxShadow: '0 0 0 5px rgba(134,184,154,0.3)',
        pointerEvents: 'none',
        // Under the cards: the card on your own block stays readable.
        zIndex: '1',
      });
      me.current = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([you.lng, you.lat]).addTo(m);
    } else me.current.setLngLat([you.lng, you.lat]);
  }, [you]);

  return <View ref={container} style={[styles.wrap, style]} />;
}

/** A block's card as a DOM marker: the same look as the native BlockMarker. */
function cardElement(block: StreetMapBlock, selected: boolean, onPress: () => void): HTMLElement {
  const look = blockLook(block, selected);
  const el = document.createElement('button');
  el.type = 'button';
  el.setAttribute('aria-label', look.label);
  Object.assign(el.style, {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    width: '72px',
    padding: `0 0 ${HINT_H}px`,
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    zIndex: look.lit ? '3' : '2',
  });
  el.addEventListener('click', (e) => {
    // Not the map's click too: the edge of a card's marker can lie over the next block.
    e.stopPropagation();
    onPress();
  });

  const hintRow = document.createElement('div');
  Object.assign(hintRow.style, { height: `${HINT_H}px`, display: 'flex', alignItems: 'flex-end' });
  if (look.hint) {
    const hint = document.createElement('div');
    hint.textContent = look.hint;
    Object.assign(hint.style, {
      background: colors.gold,
      color: colors.bgDeep,
      font: '900 8px system-ui, sans-serif',
      letterSpacing: '0.4px',
      borderRadius: '3px',
      padding: '0 4px',
      marginBottom: '1px',
      whiteSpace: 'nowrap',
      lineHeight: '12px',
    });
    hintRow.appendChild(hint);
  }
  el.appendChild(hintRow);

  const card = document.createElement('div');
  Object.assign(card.style, {
    position: 'relative',
    width: `${MAP_CARD_W}px`,
    height: `${MAP_CARD_H}px`,
    boxSizing: 'border-box',
    borderRadius: '3px',
    background: look.face,
    border: `${look.edgeWidth}px solid ${look.edge}`,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    opacity: block.taken ? '0.35' : '1',
    transform: look.lit ? 'scale(1.15)' : 'none',
    boxShadow: look.lit ? `0 0 10px ${colors.goldEdge}` : '0 1px 3px rgba(0,0,0,0.6)',
  });
  const line = (text: string, size: number, color: string) => {
    const t = document.createElement('div');
    t.textContent = text;
    Object.assign(t.style, { color, font: `900 ${size}px system-ui, sans-serif`, lineHeight: `${size + 2}px` });
    return t;
  };
  card.appendChild(line(look.top, look.top.length > 2 ? 10 : 12, look.ink));
  card.appendChild(line(look.bottom, 11, look.bottomInk));
  if (block.taken) {
    const tick = line('✓', 14, colors.gold);
    Object.assign(tick.style, { position: 'absolute', right: '-7px', bottom: '-7px' });
    card.appendChild(tick);
  }
  el.appendChild(card);
  return el;
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius, overflow: 'hidden', borderWidth: 1, borderColor: colors.line },
});
